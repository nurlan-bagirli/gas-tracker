import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null
const money = n => new Intl.NumberFormat('az-AZ', { style: 'currency', currency: 'AZN' }).format(Number(n || 0))
const number = n => new Intl.NumberFormat('az-AZ', { maximumFractionDigits: 3 }).format(Number(n || 0))
const dateLabel = d => d ? new Date(d).toLocaleDateString('az-AZ', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

function Auth({ onNotice }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [reset, setReset] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    const result = reset
      ? await supabase.auth.resetPasswordForEmail(email)
      : await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    onNotice(result.error ? result.error.message : reset ? 'Şifrə yeniləmə linki e-poçtuna göndərildi.' : 'Giriş uğurludur.')
  }
  return <main className="auth-wrap"><div className="auth-card">
    <div className="brand-mark">♨</div><p className="eyebrow">ŞƏXSİ İDARƏ PANELİ</p><h1>Gas Tracker</h1>
    <p className="muted">Qaz ödənişlərini və sayğac göstəricilərini bir yerdə izlə.</p>
    <form onSubmit={submit} className="stack">
      <label>E-poçt<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com" /></label>
      {!reset && <label>Şifrə<input type="password" autoComplete="current-password" minLength="6" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••" /></label>}
      <button className="primary" disabled={busy}>{busy ? 'Gözlə…' : reset ? 'Link göndər' : 'Daxil ol'}</button>
    </form>
    <button className="link-button" onClick={()=>setReset(!reset)}>{reset ? 'Girişə qayıt' : 'Şifrəni unutmuşam'}</button>
    <p className="tiny">Yeni hesab Supabase panelində administrator tərəfindən yaradılır.</p>
  </div></main>
}

function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [payments, setPayments] = useState([])
  const [readings, setReadings] = useState([])
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState('overview')
  const [saving, setSaving] = useState(false)
  const [payment, setPayment] = useState({ paid_at: new Date().toISOString().slice(0,10), amount_azn:'', credited_m3:'', notes:'' })
  const [reading, setReading] = useState({ observed_at: new Date().toISOString().slice(0,10), mechanical_total_m3:'', lcd_code:'', lcd_value:'', remaining_credit_m3:'', negative_credit_m3:'', notes:'' })

  async function loadData() {
    if (!supabase) return
    const [p,r] = await Promise.all([
      supabase.from('gas_payments').select('*').order('paid_at',{ascending:false}).limit(100),
      supabase.from('gas_meter_readings').select('*').order('observed_at',{ascending:false}).limit(100)
    ])
    if (p.error || r.error) setNotice(p.error?.message || r.error?.message || 'Məlumatlar yüklənmədi.')
    else { setPayments(p.data || []); setReadings(r.data || []) }
  }
  useEffect(() => {
    if (!supabase) { setLoading(false); return }
    supabase.auth.getSession().then(({data})=>{setSession(data.session);setLoading(false);if(data.session)loadData()})
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next)=>{setSession(next);if(next)loadData();else {setPayments([]);setReadings([])}})
    return ()=>listener.subscription.unsubscribe()
  }, [])

  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0,0,0,0)
  const monthPayments = payments.filter(p=>new Date(p.paid_at)>=monthStart)
  const monthPaid = monthPayments.reduce((s,p)=>s+Number(p.amount_azn||0),0)
  const totalPaid = payments.reduce((s,p)=>s+Number(p.amount_azn||0),0)
  const latestReading = readings[0]
  const previousReading = readings[1]
  const delta = latestReading?.mechanical_total_m3 != null && previousReading?.mechanical_total_m3 != null
    ? Number(latestReading.mechanical_total_m3)-Number(previousReading.mechanical_total_m3) : null
  const sortedByDate = useMemo(()=>[...payments].sort((a,b)=>new Date(b.paid_at)-new Date(a.paid_at)),[payments])

  async function savePayment(e) {
    e.preventDefault(); const form = e.currentTarget; setSaving(true)
    const {data:{user}} = await supabase.auth.getUser()
    let receiptPath = null
    const file = form.elements.receipt.files?.[0]
    if (file) {
      receiptPath = `${user.id}/receipts/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`
      const upload = await supabase.storage.from('gas-tracker-private').upload(receiptPath,file,{upsert:false})
      if (upload.error) {setNotice('Qəbz yüklənmədi: '+upload.error.message);setSaving(false);return}
    }
    const payload = {...payment, amount_azn:Number(payment.amount_azn), credited_m3:payment.credited_m3===''?null:Number(payment.credited_m3), paid_at:new Date(payment.paid_at+'T12:00:00').toISOString(), receipt_object_path:receiptPath}
    const {error} = await supabase.from('gas_payments').insert(payload)
    setSaving(false)
    if(error){setNotice(error.message);return}
    setPayment({paid_at:new Date().toISOString().slice(0,10),amount_azn:'',credited_m3:'',notes:''})
    form.reset(); setNotice('Ödəniş qeydə alındı.'); setTab('overview'); loadData()
  }
  async function saveReading(e) {
    e.preventDefault(); const form = e.currentTarget; setSaving(true)
    const {data:{user}} = await supabase.auth.getUser()
    let photoPath = null
    const photo = form.elements.meter_photo.files?.[0]
    if (photo) {
      photoPath = `${user.id}/meter/${Date.now()}-${photo.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`
      const upload = await supabase.storage.from('gas-tracker-private').upload(photoPath,photo,{upsert:false})
      if (upload.error) { setNotice('Sayğac şəkli yüklənmədi: '+upload.error.message); setSaving(false); return }
    }
    const payload = {...reading, observed_at:new Date(reading.observed_at+'T12:00:00').toISOString(), photo_object_path:photoPath}
    for (const key of ['mechanical_total_m3','lcd_value','remaining_credit_m3','negative_credit_m3']) payload[key] = reading[key]===''?null:Number(reading[key])
    const {error}=await supabase.from('gas_meter_readings').insert(payload)
    setSaving(false)
    if(error){setNotice(error.message);return}
    setReading({observed_at:new Date().toISOString().slice(0,10),mechanical_total_m3:'',lcd_code:'',lcd_value:'',remaining_credit_m3:'',negative_credit_m3:'',notes:''})
    setNotice('Sayğac göstəricisi qeydə alındı.');setTab('overview');loadData()
  }
  async function openReceipt(path) {
    const {data,error}=await supabase.storage.from('gas-tracker-private').createSignedUrl(path,60)
    if(error){setNotice(error.message);return}
    window.open(data.signedUrl,'_blank','noopener,noreferrer')
  }

  if (!supabase) return <main className="auth-wrap"><div className="auth-card"><div className="brand-mark">♨</div><h1>Konfiqurasiya lazımdır</h1><p className="muted">GitHub Actions secrets bölməsində VITE_SUPABASE_URL və VITE_SUPABASE_PUBLISHABLE_KEY əlavə edilməlidir.</p></div></main>
  if (loading) return <main className="auth-wrap"><div className="loader">Yüklənir…</div></main>
  if (!session) return <Auth onNotice={setNotice} />

  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><span className="brand-mark small">♨</span><div><b>Gas Tracker</b><small>EV İDARƏETMƏSİ</small></div></div>
      <nav><button className={tab==='overview'?'active':''} onClick={()=>setTab('overview')}>▦ <span>Ümumi baxış</span></button><button className={tab==='payment'?'active':''} onClick={()=>setTab('payment')}>＋ <span>Ödəniş əlavə et</span></button><button className={tab==='reading'?'active':''} onClick={()=>setTab('reading')}>⌁ <span>Sayğac göstəricisi</span></button><button className={tab==='history'?'active':''} onClick={()=>setTab('history')}>◷ <span>Əməliyyat tarixçəsi</span></button></nav>
      <div className="sidebar-bottom"><div className="user-chip"><span className="avatar">{session.user.email?.[0]?.toUpperCase()}</span><span className="user-email">{session.user.email}</span></div><button className="logout" onClick={()=>supabase.auth.signOut()}>Çıxış et ↗</button></div>
    </aside>
    <main className="main-content"><header className="topbar"><div><p className="eyebrow">ŞƏXSİ QAZ UÇOTU</p><h1>{tab==='overview'?'Ümumi baxış':tab==='payment'?'Ödəniş əlavə et':tab==='reading'?'Sayğac göstəricisi':'Əməliyyat tarixçəsi'}</h1></div><div className="top-date">{new Date().toLocaleDateString('az-AZ',{weekday:'long',day:'numeric',month:'long'})}</div></header>
      {notice && <div className="notice" role="status">{notice}<button onClick={()=>setNotice('')}>×</button></div>}
      {tab==='overview' && <>
        <section className="welcome"><div><p className="eyebrow light">QAZ İSTİFADƏSİNƏ NƏZARƏT</p><h2>Hər göstərici<br/>öz yerində.</h2><p>Ödənişlərini və sayğac tarixçəni dəqiq izlə.</p></div><div className="flame">♨</div></section>
        <section className="stats-grid">
          <article className="stat-card"><span className="stat-icon">₼</span><p>Bu ay ödəniş</p><strong>{money(monthPaid)}</strong><small>{monthPayments.length} əməliyyat</small></article>
          <article className="stat-card"><span className="stat-icon">↗</span><p>Ümumi ödəniş</p><strong>{money(totalPaid)}</strong><small>{payments.length} qeydiyyat</small></article>
          <article className="stat-card"><span className="stat-icon">⌁</span><p>Son sayğac göstəricisi</p><strong>{latestReading?.mechanical_total_m3==null?'—':number(latestReading.mechanical_total_m3)+' m³'}</strong><small>{latestReading?dateLabel(latestReading.observed_at):'Hələ qeyd yoxdur'}</small></article>
          <article className="stat-card"><span className="stat-icon">◷</span><p>Son iki ölçüm arası</p><strong>{delta==null?'—':number(delta)+' m³'}</strong><small>{delta==null?'İki mexaniki ölçüm lazımdır':'Ölçülmüş sərfiyyat'}</small></article>
        </section>
        <section className="panel"><div className="panel-heading"><div><h3>Son ödənişlər</h3><p>Qaz balansına etdiyin son yükləmələr</p></div><button className="text-action" onClick={()=>setTab('history')}>Hamısına bax →</button></div>
          {sortedByDate.length===0?<div className="empty">Hələ ödəniş əlavə edilməyib. İlk əməliyyatı qeyd et.</div>:<div className="table-wrap"><table><thead><tr><th>Tarix</th><th>Məbləğ</th><th>Yüklənən qaz</th><th>Qəbz</th></tr></thead><tbody>{sortedByDate.slice(0,5).map(p=><tr key={p.id}><td>{dateLabel(p.paid_at)}</td><td className="amount">{money(p.amount_azn)}</td><td>{p.credited_m3==null?'—':number(p.credited_m3)+' m³'}</td><td>{p.receipt_object_path?<button className="text-action" onClick={()=>openReceipt(p.receipt_object_path)}>Aç ↗</button>:'—'}</td></tr>)}</tbody></table></div>}
        </section>
        <p className="footnote">Qeyd: qalıq kredit və illik tarif sərhədləri hələ təsdiqlənmiş sayılmır. Sərfiyyat yalnız mexaniki sayğacın ardıcıl göstəricilərindən hesablanır.</p>
      </>}
      {tab==='payment' && <section className="panel form-panel"><div className="panel-heading"><div><h3>Yeni ödəniş</h3><p>Qəbzi əlavə et, məbləği və yüklənən qazı qeyd et.</p></div></div><form className="form-grid" onSubmit={savePayment}>
        <label>Ödəniş tarixi<input type="date" required value={payment.paid_at} onChange={e=>setPayment({...payment,paid_at:e.target.value})}/></label>
        <label>Ödənilən məbləğ (₼)<input type="number" min="0.01" step="0.01" required placeholder="40.00" value={payment.amount_azn} onChange={e=>setPayment({...payment,amount_azn:e.target.value})}/></label>
        <label>Yüklənən qaz (m³)<input type="number" min="0" step="0.001" placeholder="309" value={payment.credited_m3} onChange={e=>setPayment({...payment,credited_m3:e.target.value})}/><small>Qəbzdə göstərilən həcm. Mexaniki sərfiyyat deyil.</small></label>
        <label>Qəbz şəkli / PDF<input name="receipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"/></label>
        <label className="full">Qeyd<textarea rows="3" value={payment.notes} onChange={e=>setPayment({...payment,notes:e.target.value})} placeholder="Əlavə məlumat…"/></label>
        <div className="full form-actions"><button className="primary" disabled={saving}>{saving?'Saxlanılır…':'Ödənişi yadda saxla'}</button></div>
      </form></section>}
      {tab==='reading' && <section className="panel form-panel"><div className="panel-heading"><div><h3>Sayğac göstəricisi</h3><p>Mexaniki göstəricini LCD ekran məlumatlarından ayrı saxla.</p></div></div><form className="form-grid" onSubmit={saveReading}>
        <label>Ölçüm tarixi<input type="date" required value={reading.observed_at} onChange={e=>setReading({...reading,observed_at:e.target.value})}/></label>
        <label>Mexaniki sayğac (m³)<input type="number" min="0" step="0.001" placeholder="Məs. 1250.430" value={reading.mechanical_total_m3} onChange={e=>setReading({...reading,mechanical_total_m3:e.target.value})}/><small>Əsas sərfiyyat hesablaması bununla aparılır.</small></label>
        <label>LCD menyu kodu<input type="text" placeholder="Ekrandakı kod" value={reading.lcd_code} onChange={e=>setReading({...reading,lcd_code:e.target.value})}/></label>
        <label>LCD dəyəri<input type="number" step="0.001" placeholder="Ekrandakı rəqəm" value={reading.lcd_value} onChange={e=>setReading({...reading,lcd_value:e.target.value})}/></label>
        <label>Qalıq kredit (m³)<input type="number" step="0.001" placeholder="Yalnız dəqiq məlumdursa" value={reading.remaining_credit_m3} onChange={e=>setReading({...reading,remaining_credit_m3:e.target.value})}/></label>
        <label>Mənfi kredit (m³)<input type="number" min="0" step="0.001" placeholder="Məs. 87" value={reading.negative_credit_m3} onChange={e=>setReading({...reading,negative_credit_m3:e.target.value})}/></label>
        <label>Sayğac şəkli<input name="meter_photo" type="file" accept="image/jpeg,image/png,image/webp"/></label>
        <label className="full">Qeyd<textarea rows="3" value={reading.notes} onChange={e=>setReading({...reading,notes:e.target.value})} placeholder="LCD kodunun izahı və ya müşahidə…"/></label>
        <div className="full form-actions"><button className="primary" disabled={saving}>{saving?'Saxlanılır…':'Göstəricini yadda saxla'}</button></div>
      </form></section>}
      {tab==='history' && <section className="panel"><div className="panel-heading"><div><h3>Əməliyyat tarixçəsi</h3><p>Ödənişlər və sayğac ölçümləri</p></div></div><h4>Ödənişlər</h4>{payments.length===0?<div className="empty">Ödəniş yoxdur.</div>:<div className="table-wrap"><table><thead><tr><th>Tarix</th><th>Məbləğ</th><th>Yüklənən qaz</th><th>Qəbz</th></tr></thead><tbody>{sortedByDate.map(p=><tr key={p.id}><td>{dateLabel(p.paid_at)}</td><td className="amount">{money(p.amount_azn)}</td><td>{p.credited_m3==null?'—':number(p.credited_m3)+' m³'}</td><td>{p.receipt_object_path?<button className="text-action" onClick={()=>openReceipt(p.receipt_object_path)}>Aç ↗</button>:'—'}</td></tr>)}</tbody></table></div>}<h4 className="history-subtitle">Sayğac ölçümləri</h4>{readings.length===0?<div className="empty">Ölçüm yoxdur.</div>:<div className="table-wrap"><table><thead><tr><th>Tarix</th><th>Mexaniki göstərici</th><th>LCD kodu</th><th>LCD dəyəri</th></tr></thead><tbody>{readings.map(r=><tr key={r.id}><td>{dateLabel(r.observed_at)}</td><td>{r.mechanical_total_m3==null?'—':number(r.mechanical_total_m3)+' m³'}</td><td>{r.lcd_code||'—'}</td><td>{r.lcd_value==null?'—':number(r.lcd_value)}</td></tr>)}</tbody></table></div>}</section>}
      <footer>Gas Tracker · Məlumatlar Supabase-də şəxsi hesabınla qorunur.</footer>
    </main>
  </div>
}
export default App
