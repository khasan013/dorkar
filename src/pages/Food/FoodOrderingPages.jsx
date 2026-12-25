import { useCallback, useEffect, useRef, useState } from 'react'
import { redirectToLogin, readAuthSession, signOut } from '../../auth/session'
import CustomerLocationPicker from '../../components/CustomerLocationPicker'
import { getMyProfile } from '../../services/profileApi'
import { checkoutFoodCart, clearFoodCart, getFoodCart, getFoodCheckoutCoupons, getFoodCheckoutPaymentMethods, quoteFoodCart, updateFoodCart } from '../../services/foodOrderApi'
import { getPublicRestaurant, getPickupOptions } from '../../services/restaurantApi'
import './FoodOrderingPages.css'

const LOCAL_CART_KEY = 'dorkar-food-cart'
const money = value => `৳${Number(value || 0).toLocaleString('en-BD', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

function readLocalCart() {
  try {
    const cart = JSON.parse(localStorage.getItem(LOCAL_CART_KEY) || 'null')
    return cart && Array.isArray(cart.items) ? cart : null
  } catch { return null }
}

function saveLocalCart(cart) {
  if (!cart?.items?.length) localStorage.removeItem(LOCAL_CART_KEY)
  else localStorage.setItem(LOCAL_CART_KEY, JSON.stringify(cart))
}

function cartFromServer(remote) {
  if (!remote?.items?.length) return null
  return {
    restaurantId: remote.restaurantId,
    restaurantName: remote.restaurantName,
    items: remote.items.map(item => ({
      slug: item.slug || item.itemId,
      restaurantId: item.restaurantId || remote.restaurantId,
      restaurantName: item.restaurantName || remote.restaurantName,
      name: item.name,
      imageUrl: item.imageUrl || '',
      quantity: Number(item.quantity || 1),
      price: Number(item.unitPrice ?? item.price ?? 0),
      lineTotal: Number(item.lineTotal || 0),
    })),
    subtotal: Number(remote.subtotal || 0),
    platformFee: Number(remote.platformFee || 0),
    deliveryFee: Number(remote.deliveryFee || 0),
    total: Number(remote.total || 0),
  }
}

function useFoodCart() {
  const session = readAuthSession()
  const token = session?.accessToken
  const initialCart = readLocalCart()
  const [cart, setCart] = useState(initialCart)
  const cartRef = useRef(initialCart)
  const [loading, setLoading] = useState(Boolean(token))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const requestQueue = useRef(Promise.resolve())

  const apply = useCallback(async nextCart => {
    const previous = cartRef.current
    if (nextCart) {
      const sources = new Map(nextCart.items.map(item => [item.restaurantId || nextCart.restaurantId, item.restaurantName || nextCart.restaurantName]))
      const restaurantId = sources.has(nextCart.restaurantId) ? nextCart.restaurantId : sources.keys().next().value
      nextCart = { ...nextCart, restaurantId, restaurantName: [...sources.values()].join(' + ') }
    }
    cartRef.current = nextCart
    setCart(nextCart)
    saveLocalCart(nextCart)
    setError('')
    if (!token) return
    setSaving(true)
    requestQueue.current = requestQueue.current.catch(() => {}).then(() => nextCart?.items?.length
      ? updateFoodCart({
          restaurantId: nextCart.restaurantId,
          items: nextCart.items.map(item => ({ restaurantId: item.restaurantId, itemId: item.slug, quantity: item.quantity })),
        }, token)
      : clearFoodCart(token))
    try {
      const saved = await requestQueue.current
      if (cartRef.current === nextCart && saved?.items?.length) {
        const normalized = cartFromServer(saved)
        cartRef.current = normalized
        setCart(normalized)
        saveLocalCart(normalized)
      }
    } catch (reason) {
      cartRef.current = previous
      setCart(previous)
      saveLocalCart(previous)
      setError(reason.message || 'Your cart could not be synced with the server.')
    } finally { setSaving(false) }
  }, [token])

  useEffect(() => {
    if (!token) { setLoading(false); return undefined }
    const controller = new AbortController()
    setLoading(true)
    getFoodCart(token, controller.signal).then(async remote => {
      if (controller.signal.aborted) return
      const serverCart = cartFromServer(remote)
      if (serverCart) {
        cartRef.current = serverCart; setCart(serverCart); saveLocalCart(serverCart)
      } else if (cartRef.current?.items?.length) {
        const local = cartRef.current
        const synced = await updateFoodCart({ restaurantId: local.restaurantId, items: local.items.map(item => ({ restaurantId: item.restaurantId, itemId: item.slug, quantity: item.quantity })) }, token)
        const normalized = cartFromServer(synced) || local
        cartRef.current = normalized; setCart(normalized); saveLocalCart(normalized)
      }
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason.message || 'Could not load your saved cart.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token])

  const changeQuantity = async (selected, delta) => {
    if (saving) return
    const current = cartRef.current
    if (!current) return
    const items = current.items.map(item => item === selected ? { ...item, quantity: item.quantity + delta } : item).filter(item => item.quantity > 0)
    await apply(items.length ? { ...current, items } : null)
  }

  const addItem = async (restaurant, item) => {
    const current = cartRef.current
    const base = current || { restaurantId: restaurant.slug, restaurantName: restaurant.name, items: [] }
    const sources = new Set(base.items.map(row => row.restaurantId || base.restaurantId))
    if (sources.size && !sources.has(restaurant.slug)) {
      if (sources.size >= 2) return setError('You can order from up to two restaurants. Remove one from your cart first.')
      if (!token) return setError('Sign in to check the distance before adding a second restaurant.')
      if (!window.confirm('Add a second pickup? Restaurants must be within 100 m of each other. Delivery costs 50% more unless the second restaurant declines.')) return
    }
    const existing = base.items.find(row => row.slug === item.slug && (row.restaurantId || base.restaurantId) === restaurant.slug)
    const items = existing
      ? base.items.map(row => row === existing ? { ...row, quantity: row.quantity + 1 } : row)
      : [...base.items, { restaurantId: restaurant.slug, restaurantName: restaurant.name, slug: item.slug, name: item.name, description: item.description, category: item.category, imageUrl: item.imageUrl, price: Number(item.price || 0), quantity: 1 }]
    await apply({ ...base, items })
  }

  const clear = () => apply(null)
  return { cart, cartRef, token, session, loading, saving, error, setError, addItem, changeQuantity, clear }
}

function pageHeading(title, subtitle) {
  return <header className="food-order-heading"><span className="eyebrow">DORKAR FOOD</span><h1>{title}</h1><p>{subtitle}</p></header>
}

function ErrorNotice({ children }) { return children ? <p className="food-order-error" role="alert">{children}</p> : null }

function FoodQuantity({ quantity, onMinus, onPlus }) {
  return <div className="food-quantity"><button type="button" aria-label="Remove one" onClick={onMinus}>−</button><b>{quantity}</b><button type="button" aria-label="Add one" onClick={onPlus}>+</button></div>
}

export function FoodDetailsOrderPage() {
  const slug = new URLSearchParams(window.location.search).get('restaurant')
  const [restaurant, setRestaurant] = useState(null)
  const [loading, setLoading] = useState(Boolean(slug))
  const [error, setError] = useState('')
  const cartState = useFoodCart()

  useEffect(() => {
    if (!slug) return undefined
    const controller = new AbortController()
    getPublicRestaurant(slug, controller.signal).then(setRestaurant).catch(reason => {
      if (reason.name !== 'AbortError') setError(reason.message || 'Restaurant could not be loaded.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [slug])

  if (!slug) return <section className="food-order-page">{pageHeading('Choose a restaurant', 'Open a restaurant from the food catalog to view its menu.')}<a className="button primary" href="/food/restaurants">Browse restaurants</a></section>
  if (loading) return <section className="food-order-page">{pageHeading('Loading menu', 'Getting the current restaurant menu…')}</section>
  if (error || !restaurant) return <section className="food-order-page">{pageHeading('Menu unavailable', error || 'This restaurant could not be found.')}<a className="button outline" href="/food/restaurants">Back to restaurants</a></section>

  const menu = (restaurant.menu || []).filter(item => item.available !== false)
  const count = cartState.cart?.items?.reduce((total, item) => total + item.quantity, 0) || 0
  return <section className="food-order-page">
    <a className="food-back-link" href="/food/restaurants">← All restaurants</a>
    <header className="food-restaurant-hero">
      {restaurant.imageUrl ? <img src={restaurant.imageUrl} alt={`${restaurant.name} logo`}/> : <span>🍽</span>}
      <div><span className="eyebrow">{[restaurant.cuisine, restaurant.area].filter(Boolean).join(' · ')}</span><h1>{restaurant.name}</h1><p>{restaurant.description || 'Fresh meals prepared by your local restaurant.'}</p><small>★ {restaurant.rating || 'New'} · {restaurant.deliveryTime || 'Delivery time varies'} · {restaurant.address || restaurant.area || 'Location not listed'}</small></div>
    </header>
    <div className="food-menu-heading"><div><h2>Menu</h2><p>Prices are confirmed again by the server at checkout.</p></div><span>{menu.length} available {menu.length === 1 ? 'item' : 'items'}</span></div>
    {menu.length ? <div className="food-order-menu">{menu.map(item => <article className="food-order-item" key={item.slug}><div className="food-order-item-photo">{item.imageUrl ? <img src={item.imageUrl} alt=""/> : <span>🍽</span>}</div><div className="food-order-item-copy"><b>{item.name}</b><p>{item.description || item.category || 'Restaurant menu item'}</p><strong>৳ {Number(item.price || 0).toLocaleString('en-BD')}</strong></div><button className="food-add-button" type="button" disabled={cartState.loading || cartState.saving} onClick={() => cartState.addItem(restaurant, item)}>{cartState.loading ? 'Loading…' : 'Add'}</button></article>)}</div> : <div className="food-order-empty"><b>No items are available yet</b><p>This restaurant has not published menu items.</p></div>}
    <ErrorNotice>{cartState.error}</ErrorNotice>
    {count > 0 && <a className="food-cart-bar" href={cartState.saving ? undefined : "/cart"}><span>{count} {count === 1 ? 'item' : 'items'} · {cartState.saving ? 'Saving…' : 'Cart updated'}</span><b>View cart →</b></a>}
  </section>
}

function PickupOptions({ slug }) {
  const [options, setOptions] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    getPickupOptions(slug, controller.signal).then(setOptions).catch(reason => {
      if (!controller.signal.aborted) setError(reason.message)
    })
    return () => controller.abort()
  }, [slug])
  return <section className="food-pickup-options">
    <strong>Add a second restaurant within 100 m (+50% delivery)</strong>
    {error ? <p role="alert">{error}</p> : !options ? <p>Finding nearby restaurants…</p>
      : !options.length ? <p>No other restaurants are open within 100 m.</p>
      : options.map(option => <a key={option.slug} className="food-back-link"
          href={`/food/details?restaurant=${encodeURIComponent(option.slug)}`}>
          {option.name} · {Math.round(option.distanceMeters)} m →
        </a>)}
  </section>
}

export function FoodCartOrderPage() {
  const state = useFoodCart()
  const { cart } = state
  const subtotal = cart?.items?.reduce((total, item) => total + Number(item.price || 0) * Number(item.quantity || 0), 0) || 0
  const delivery = Number(cart?.deliveryFee ?? 50)
  return <section className="food-order-page">
    {pageHeading('Your cart', cart?.restaurantName ? `Order from ${cart.restaurantName}.` : 'Review your food items before checkout.')}
    {state.loading ? <div className="food-order-empty">Loading your saved cart…</div> : !cart?.items?.length ? <div className="food-order-empty"><b>Your cart is empty</b><p>Choose a restaurant and add dishes to get started.</p><a className="button primary" href="/food/restaurants">Browse restaurants</a></div> : <>
      <div className="food-cart-lines">{cart.items.map(item => <article className="food-cart-line" key={JSON.stringify([item.restaurantId, item.slug])}><div className="food-order-item-photo">{item.imageUrl ? <img src={item.imageUrl} alt=""/> : <span>🍽</span>}</div><div className="food-order-item-copy"><b>{item.name}</b><p>{item.restaurantName}</p>{item.description && <p>{item.description}</p>}<strong>৳ {Number(item.price || 0).toLocaleString('en-BD')}</strong></div><FoodQuantity quantity={item.quantity} onMinus={() => state.changeQuantity(item, -1)} onPlus={() => state.changeQuantity(item, 1)}/></article>)}</div>
      {new Set(cart.items.map(item => item.restaurantId || cart.restaurantId)).size === 1
        ? <PickupOptions key={cart.restaurantId} slug={cart.restaurantId}/>
        : <p>One rider will collect both orders. The delivery estimate includes the 50% second pickup fee.</p>}
      <div className="food-order-summary"><div><span>Subtotal</span><b>৳ {subtotal.toLocaleString('en-BD')}</b></div><div><span>Delivery fee estimate</span><b>৳ {delivery.toLocaleString('en-BD')}</b></div><div><span>Platform fee</span><b>{cart.platformFee == null ? "At checkout" : money(cart.platformFee)}</b></div><div className="food-total"><span>Estimated total</span><b>৳ {(subtotal + delivery + (cart.platformFee || 0)).toLocaleString('en-BD')}</b></div><small>The server recalculates prices, availability, and delivery fee before placing the order.</small></div>
      <ErrorNotice>{state.error}</ErrorNotice>
      <div className="food-cart-actions"><button className="button outline" type="button" disabled={state.saving} onClick={state.clear}>Clear cart</button><a className={`button primary${state.saving ? ' is-disabled' : ''}`} href={state.saving ? undefined : '/checkout'}>Continue to checkout</a></div>
    </>}
  </section>
}

function accountPhone(user) {
  return user?.phone || user?.phoneNumber || user?.mobile || user?.contactPhone || ''
}

function validPhone(value) {
  const normalized = String(value || '').replace(/[\s()-]/g, '')
  return /^(\+?88)?01[3-9]\d{8}$/.test(normalized)
}

function normalizedPhone(value) { return String(value || '').replace(/[\s()-]/g, '') }

function isCashPaymentMethod(method) {
  return /cash|cod|pay on delivery/i.test(`${method?.id || ''} ${method?.label || ''}`)
}

function CheckoutIcon({ name }) {
  const paths = {
    profile: <><circle cx="12" cy="8" r="3.4"/><path d="M5 20c.7-3.2 3.1-5 7-5s6.3 1.8 7 5"/></>,
    cart: <><path d="M3 4h2l2.3 11.2a2 2 0 0 0 2 1.6h8.4a2 2 0 0 0 1.9-1.4L21 8H6"/><circle cx="10" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></>,
    orders: <><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16M8 14h3m-3 3h6"/></>,
    pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/></>,
    card: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4L7.3 15a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z"/></>,
    logout: <><path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m4-4 4-4-4-4m4 4H8"/></>,
    location: <><path d="M12 21s7-6.4 7-12a7 7 0 1 0-14 0c0 5.6 7 12 7 12Z"/><circle cx="12" cy="9" r="2.3"/></>,
    phone: <><path d="M6 3h4l2 5-3 2a15 15 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2Z"/></>,
    ticket: <><path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4Z"/><path d="M12 8v1m0 2v1m0 2v2"/></>,
    cash: <><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9h.01M18 15h.01"/></>,
    food: <><path d="M5 3v7m3-7v7m-3-3h3M7 10v11m9-18v18m0-18c3 4 3 8 0 10"/></>,
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.profile}</svg>
}

const checkoutAccountLinks = [
  ['profile', 'My Profile', '/profile'],
  ['cart', 'Place Order', '/checkout'],
  ['orders', 'My Orders', '/orders/history'],
  ['pin', 'Saved Addresses', '/profile#saved-locations'],
  ['card', 'Payment Methods', '/payment'],
  ['ticket', 'Coupons & Offers', '#checkout-coupon'],
  ['settings', 'Settings', '/settings'],
]

export function FoodCheckoutOrderPage() {
  const state = useFoodCart()
  const [profile, setProfile] = useState(() => state.session?.user || {})
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [location, setLocation] = useState(() => { try { return JSON.parse(localStorage.getItem('dorkar-selected-location') || 'null') } catch { return null } })
  const [showLocationPicker, setShowLocationPicker] = useState(false)
  const [phone, setPhone] = useState(() => accountPhone(readAuthSession()?.user))
  const [phoneEdited, setPhoneEdited] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState('CASH_ON_DELIVERY')
  const [note, setNote] = useState('')
  const [couponDraft, setCouponDraft] = useState('')
  const [couponCode, setCouponCode] = useState('')
  const [coupons, setCoupons] = useState([])
  const [paymentMethods, setPaymentMethods] = useState([])
  const [paymentMethodsLoading, setPaymentMethodsLoading] = useState(true)
  const [paymentMethodsError, setPaymentMethodsError] = useState('')
  const [paymentMethodsAttempt, setPaymentMethodsAttempt] = useState(0)
  const [quote, setQuote] = useState(null)
  const [quotedKey, setQuotedKey] = useState('')
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [quoteError, setQuoteError] = useState('')
  const [quoteAttempt, setQuoteAttempt] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState(null)
  const [formError, setFormError] = useState('')
  const submitLock = useRef(false)

  useEffect(() => {
    const token = state.token
    if (!token) return undefined
    const controller = new AbortController()
    getMyProfile(token, controller.signal).then(profile => {
      setProfile(profile || {})
      const saved = accountPhone(profile)
      if (saved && !phoneEdited) setPhone(saved)
    }).catch(() => {})
    return () => controller.abort()
  }, [state.token, phoneEdited])

  useEffect(() => {
    if (!state.token) return undefined
    const controller = new AbortController()
    setPaymentMethodsLoading(true)
    setPaymentMethodsError('')
    Promise.all([
      getFoodCheckoutPaymentMethods(state.token, controller.signal).catch(error => {
        if (!controller.signal.aborted) setPaymentMethodsError(error.status === 401 ? 'Your session may have expired. Sign in again to load payment methods.' : error.message || 'Payment methods are unavailable.')
        return []
      }),
      getFoodCheckoutCoupons(state.token, controller.signal).catch(() => []),
    ]).then(([methods, availableCoupons]) => {
      if (controller.signal.aborted) return
      const safeMethods = Array.isArray(methods) ? methods.filter(item => item?.id && item?.label) : []
      setPaymentMethods(safeMethods)
      if (safeMethods.length && !safeMethods.some(item => item.id === paymentMethod)) setPaymentMethod(safeMethods[0].id)
      const safeCoupons = Array.isArray(availableCoupons) ? availableCoupons : []
      setCoupons(safeCoupons)
      setPaymentMethodsLoading(false)
    })
    return () => controller.abort()
  }, [state.token, paymentMethodsAttempt])

  const address = location?.formattedAddress || location?.address || location?.manualAddress || ''
  const locationForOrder = value => setLocation(value)
  const quotePayload = {
    deliveryAddress: address.trim(), contactPhone: normalizedPhone(phone), paymentMethod,
    note: note.trim() || null, deliveryLatitude: location?.latitude ?? null,
    deliveryLongitude: location?.longitude ?? null, couponCode: couponCode || null,
  }
  const currentQuoteKey = JSON.stringify({
    restaurantId: state.cart?.restaurantId,
    items: (state.cart?.items || []).map(item => [item.restaurantId, item.slug, item.quantity]),
    address: quotePayload.deliveryAddress, latitude: quotePayload.deliveryLatitude,
    longitude: quotePayload.deliveryLongitude, phone: quotePayload.contactPhone,
    payment: quotePayload.paymentMethod, note: quotePayload.note, coupon: quotePayload.couponCode,
  })

  useEffect(() => {
    setQuote(null)
    setQuotedKey('')
    setQuoteError('')
    setQuoteLoading(false)
    if (!state.token || !state.cart?.items?.length || !address.trim() || !validPhone(phone)
      || location?.latitude == null || location?.longitude == null || !paymentMethod) return undefined
    let active = true
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setQuoteLoading(true)
      quoteFoodCart(quotePayload, state.token, controller.signal)
        .then(result => { if (active) { setQuote(result); setQuotedKey(currentQuoteKey) } })
        .catch(error => { if (active && error.name !== 'AbortError') setQuoteError(error.message || 'Could not confirm the order total.') })
        .finally(() => { if (active) setQuoteLoading(false) })
    }, 300)
    return () => { active = false; clearTimeout(timer); controller.abort() }
  }, [state.token, state.cart, address, phone, location?.latitude, location?.longitude, paymentMethod, note, couponCode, quoteAttempt])

  const applyCoupon = code => {
    const normalized = String(code || '').trim().toUpperCase()
    setCouponCode(normalized)
    setCouponDraft(normalized)
    setFormError('')
  }

  const placeOrder = async event => {
    if (submitLock.current) return
    event.preventDefault(); setFormError(''); state.setError('')
    if (!state.token) { redirectToLogin('/checkout'); return }
    if (!state.cart?.items?.length) { setFormError('Your cart is empty. Add a food item before checkout.'); return }
    if (!address.trim()) { setFormError('Choose a delivery address on the map.'); return }
    if (location?.latitude == null || location?.longitude == null || !Number.isFinite(Number(location.latitude)) || !Number.isFinite(Number(location.longitude))) { setFormError('Select the exact delivery point on the map so the restaurant can confirm delivery distance and fee.'); return }
    if (!validPhone(phone)) { setFormError('Enter a valid Bangladesh mobile number.'); return }
    if (!quote || quotedKey !== currentQuoteKey) { setFormError(quoteError || 'Wait for the server to confirm your order total.'); return }
    submitLock.current = true
    setSubmitting(true)
    try {
      const order = await checkoutFoodCart({
        expectedTotal: quote.total,
        deliveryAddress: address.trim(),
        contactPhone: normalizedPhone(phone),
        paymentMethod,
        couponCode: couponCode || null,
        note: note.trim() || null,
        deliveryLatitude: location?.latitude ?? null,
        deliveryLongitude: location?.longitude ?? null,
      }, state.token)
      saveLocalCart(null)
      state.cartRef.current = null
      setSuccess(order)
    } catch (reason) {
      setQuoteAttempt(attempt => attempt + 1)
      setFormError(reason.message || 'Your order could not be placed. Check the delivery details and try again.')
    } finally { submitLock.current = false; setSubmitting(false) }
  }

  const customer = profile || state.session?.user || {}
  const customerName = customer.name || customer.fullName || 'Your account'
  const customerAvatar = customer.avatarUrl || customer.profileImageUrl || ''
  const customerInitials = customerName.split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || 'U'
  const customerRole = customer.role ? String(customer.role).toLowerCase().replace(/[_-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase()) : 'Dorkar account'
  const hasOnlinePaymentMethod = paymentMethods.some(method => /online|card|bkash|nagad|wallet|ssl/i.test(`${method.id} ${method.label}`))

  if (success) return <section className="food-order-page food-checkout-page"><div className="food-order-success"><span>✓</span><h2>Your order was placed</h2><p>{success.id ? `Order #${success.id} is now in your order history.` : 'You can track updates from your order history.'}</p><div>{success.id && <a className="button primary" href={`/orders/${encodeURIComponent(success.id)}/track`}>Track your order</a>}<a className="button outline" href="/orders/history">View order history</a></div></div></section>

  return <section className="food-order-page food-checkout-page">
    {!state.token && <div className="food-order-empty"><b>Sign in to place your order</b><p>Your cart is saved on this device. Sign in to attach it to your account and continue.</p><button className="button primary" type="button" onClick={() => redirectToLogin('/checkout')}>Sign in to continue</button></div>}
    {state.token && state.loading && !state.cart && <p className="food-checkout-loading" role="status">Loading your cart and account details…</p>}
    {state.token && state.cart?.items?.length > 0 && <div className="food-checkout-profile-layout">
      <aside className={`food-checkout-account${accountMenuOpen ? ' is-open' : ''}`}>
        <button className="food-checkout-account-toggle" type="button" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen(open => !open)}><span><CheckoutIcon name="profile"/> Account menu</span><span aria-hidden="true">{accountMenuOpen ? '−' : '+'}</span></button>
        <div className="food-checkout-account-content">
          <div className="food-checkout-user">
            <span className="food-checkout-avatar">{customerAvatar ? <img src={customerAvatar} alt=""/> : customerInitials}</span>
            <span className="food-checkout-user-copy"><b>{customerName}</b><small>{customerRole}</small></span>
          </div>
          <nav className="food-checkout-account-nav" aria-label="Account navigation">
            {checkoutAccountLinks.map(([icon, label, href]) => <a key={label} href={href} className={label === 'Place Order' ? 'is-active' : ''} onClick={label === 'Coupons & Offers' ? event => { event.preventDefault(); document.getElementById('checkout-coupon')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) } : undefined}><CheckoutIcon name={icon}/><span>{label}</span></a>)}
          </nav>
          <button className="food-checkout-logout" type="button" onClick={signOut}><CheckoutIcon name="logout"/><span>Log out</span></button>
        </div>
      </aside>

      <div className="food-checkout-main">
        <header className="food-order-heading food-checkout-heading">
          <nav className="food-checkout-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">›</span><b>Place Order</b></nav>
          <div className="food-checkout-title"><span className="food-checkout-title-icon"><CheckoutIcon name="cart"/></span><div><h1>Place Order</h1><p>Review your delivery details, apply a coupon, choose payment method and place your order.</p></div></div>
        </header>

        <form className="food-checkout-layout" onSubmit={placeOrder}>
          <div className="food-checkout-form">
            <section className="food-checkout-card">
              <h2><CheckoutIcon name="location"/>Delivery Location</h2>
              <button className="food-checkout-address" type="button" onClick={() => setShowLocationPicker(value => !value)} aria-expanded={showLocationPicker}>
                <span className="food-checkout-address-icon"><CheckoutIcon name="location"/></span>
                <span><b>Deliver to {location?.label || 'Home'}</b><small>{address || 'Choose a delivery address'}</small></span>
                <span className="food-checkout-address-action">{showLocationPicker ? 'Close' : 'Change'} <span aria-hidden="true">{showLocationPicker ? '−' : '›'}</span></span>
              </button>
              {!address && <p className="food-checkout-address-hint">Choose a saved address or select the exact delivery point on the map.</p>}
              {showLocationPicker && <div className="food-checkout-location-picker"><CustomerLocationPicker compact label="Delivery address" value={location} onSelect={value => { locationForOrder(value); setShowLocationPicker(false) }} showAddressDetails={false}/></div>}
              <label className="food-order-field"><span>Delivery Note <small>Optional</small></span><textarea value={note} onChange={event => setNote(event.target.value)} placeholder="Apartment, floor, or any special instruction for the rider…" rows="2" maxLength="500"/></label>
            </section>

            <div className="food-checkout-secondary-fields">
              <section className="food-checkout-card">
                <h2><CheckoutIcon name="phone"/>Contact Phone</h2>
                <label className="food-order-field"><span>Phone number</span><input value={phone} onChange={event => { setPhoneEdited(true); setPhone(event.target.value) }} placeholder="01XXXXXXXXX" type="tel" inputMode="tel" autoComplete="tel" required aria-invalid={Boolean(phone && !validPhone(phone) && phoneEdited)}/></label>
                <small className="food-account-phone-hint">Prefilled from your Dorkar account. You can change it for this order.</small>
              </section>

              <section className="food-checkout-card" id="checkout-coupon">
                <h2><CheckoutIcon name="ticket"/>Apply Coupon</h2>
                <div className="food-coupon-entry"><label className="sr-only" htmlFor="checkout-coupon-code">Coupon code</label><input id="checkout-coupon-code" value={couponDraft} onChange={event => setCouponDraft(event.target.value.toUpperCase())} placeholder="Enter coupon code" maxLength="32"/><button type="button" className="button outline" onClick={() => applyCoupon(couponDraft)} disabled={!couponDraft.trim()}>Apply</button></div>
                {couponCode && <button className="food-coupon-remove" type="button" onClick={() => applyCoupon('')}>Remove {couponCode}</button>}
                {coupons.length > 0 && <div className="food-coupon-list">{coupons.map(coupon => <button type="button" key={coupon.code} onClick={() => applyCoupon(coupon.code)}><span><b>{coupon.title || coupon.code}</b><small>{coupon.description || `${coupon.code} · terms apply`}</small></span><strong>Use</strong></button>)}</div>}
              </section>
            </div>

            <section className="food-checkout-card">
              <h2><CheckoutIcon name="card"/>Payment Method</h2>
              {paymentMethods.length ? <div className="food-payment-options">{paymentMethods.map(method => <label key={method.id} className={paymentMethod === method.id ? 'is-selected' : ''}><span className="food-payment-icon"><CheckoutIcon name={isCashPaymentMethod(method) ? 'cash' : 'card'}/></span><input type="radio" name="food-payment" checked={paymentMethod === method.id} onChange={() => setPaymentMethod(method.id)}/><span><b>{method.label}</b><small>{isCashPaymentMethod(method) ? 'Pay with cash when you receive your order' : 'Pay securely using an available online method'}</small></span><i aria-hidden="true">{paymentMethod === method.id ? '✓' : ''}</i></label>)}{!hasOnlinePaymentMethod && <label className="food-payment-coming-soon" aria-disabled="true"><span className="food-payment-icon"><CheckoutIcon name="card"/></span><input type="radio" name="food-payment" disabled/><span><b>Pay Online</b><small>Coming soon — available after online payment setup</small></span><i aria-hidden="true"/></label>}</div> : paymentMethodsLoading ? <p className="food-checkout-muted" role="status">Loading available payment methods…</p> : <div className="food-checkout-error" role="alert">{paymentMethodsError || 'Payment methods are unavailable.'} <button className="food-checkout-retry" type="button" onClick={() => setPaymentMethodsAttempt(attempt => attempt + 1)}>Retry</button></div>}
            </section>
          </div>

          <aside className="food-checkout-summary" aria-label="Order summary and total">
            <div className="food-checkout-summary-heading"><span><CheckoutIcon name="food"/></span><h2>Order Summary</h2></div>
            <div className="food-checkout-restaurant"><span className="food-checkout-restaurant-mark"><CheckoutIcon name="food"/></span><span><b>{state.cart.restaurantName}</b><small>{state.cart.items.length} {state.cart.items.length === 1 ? 'item' : 'items'} in your order</small></span><a href="/cart" aria-label="Edit cart">›</a></div>
            <div className="food-checkout-lines">{state.cart.items.map(item => <div className="food-checkout-line" key={JSON.stringify([item.restaurantId, item.slug])}><span className="food-checkout-thumb">{item.imageUrl ? <img src={item.imageUrl} alt={item.name}/> : <CheckoutIcon name="food"/>}</span><span className="food-checkout-line-copy"><b>{item.name}</b><span>{item.restaurantName} · {money(item.price)} each</span></span><b className="food-checkout-quantity">×{item.quantity}</b></div>)}</div>
            <a className="food-checkout-edit-cart" href="/cart">Edit cart</a>
            <section className="food-checkout-price" aria-live="polite">
              <h3><CheckoutIcon name="orders"/>Price Details</h3>
              <div><span>Item total</span><b>{quote ? money(quote.itemTotal) : quoteLoading ? 'Calculating…' : 'Complete details for quote'}</b></div>
              <div><span>Delivery fee{quote?.extraDeliveryFee > 0 && <small> (includes {money(quote.extraDeliveryFee)} for pickup 2)</small>}</span><b>{quote ? money(quote.deliveryFee) : quoteLoading ? 'Calculating…' : 'Awaiting quote'}</b></div>
              <div><span>Platform fee</span><b>{quote ? money(quote.platformFee) : "Awaiting quote"}</b></div>
              <div className="food-checkout-discount"><span>Discount{quote?.couponCode ? ` (${quote.couponCode})` : couponCode ? ` (${couponCode})` : ''}</span><b>{quote ? `−${money(quote.discount)}` : quoteLoading ? 'Calculating…' : 'Awaiting quote'}</b></div>
              <div className="food-checkout-grand"><span>Total Payable</span><b>{quote ? money(quote.total) : quoteLoading ? 'Calculating…' : 'Awaiting quote'}</b></div>
              {quoteError && <div className="food-checkout-error" role="alert"><span>{/direction|routing/i.test(quoteError) ? 'The route service is temporarily unavailable, so we can’t confirm the delivery fee yet.' : quoteError}</span><button className="food-checkout-retry" type="button" onClick={() => setQuoteAttempt(attempt => attempt + 1)}>Retry quote</button></div>}
              {!address.trim() && <p className="food-checkout-quote-hint">Select a delivery address to get your server-confirmed total.</p>}
            </section>
            <ErrorNotice>{formError || state.error}</ErrorNotice>
            <button className="button primary food-place-order" type="submit" disabled={submitting || state.loading || state.saving || quoteLoading || !quote || quotedKey !== currentQuoteKey || !paymentMethods.length}>{submitting ? 'Placing order…' : quoteLoading ? 'Confirming total…' : quote ? `Place Order · ${money(quote.total)}` : 'Place Order'}</button>
          </aside>
        </form>
      </div>
    </div>}
    {state.cart?.items?.length === 0 && !state.loading && state.token && <div className="food-order-empty"><b>Your cart is empty</b><p>Add food before you check out.</p><a className="button primary" href="/food/restaurants">Browse restaurants</a></div>}
  </section>
}
