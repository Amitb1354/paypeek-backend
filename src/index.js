import express from 'express'
import cors from 'cors'
import 'dotenv/config'
import { supabase } from './supabase.js'

const app  = express()
const PORT = process.env.PORT || 4000

app.use(cors({ origin: [process.env.FRONTEND_URL || 'http://localhost:5173', 'https://paypeek.co'] }))
app.use(express.json())

// ─── Validation helpers ───────────────────────────────────────────
const VALID_CURRENCIES = ['USD','EUR','GBP','AUD','CAD','INR','NPR','SGD','AED','JPY','CHF','SEK','NOK']
const VALID_LEVELS = ['Junior','Mid-level','Senior','Lead','Manager','Director','Executive']

function validateSalary(body) {
  const { role, level, country, amount, currency, years_exp } = body
  if (!role?.trim())                        return 'Role is required.'
  if (role.length > 100)                    return 'Role too long.'
  if (!VALID_LEVELS.includes(level))        return 'Invalid level.'
  if (!country?.trim())                     return 'Country is required.'
  if (!amount || isNaN(amount) || amount <= 0) return 'Valid salary amount required.'
  if (amount > 100000000)                   return 'Salary amount too high.'
  if (!VALID_CURRENCIES.includes(currency)) return 'Invalid currency.'
  if (isNaN(years_exp) || years_exp < 0 || years_exp > 60) return 'Invalid years of experience.'
  return null
}

// ─── GET /api/salaries ─────────────────────────────────────────────
app.get('/api/salaries', async (req, res) => {
  try {
    const { role, country, level, industry, sort, q, limit = 30, offset = 0 } = req.query

    let query = supabase
      .from('salaries')
      .select('*', { count: 'exact' })
      .eq('approved', true)
      .range(parseInt(offset), parseInt(offset) + parseInt(limit) - 1)

    if (role)     query = query.ilike('role', `%${role}%`)
    if (country)  query = query.eq('country', country)
    if (level)    query = query.eq('level', level)
    if (industry) query = query.eq('industry', industry)
    if (q)        query = query.or(`role.ilike.%${q}%,company.ilike.%${q}%,country.ilike.%${q}%`)

    if (sort === 'highest') query = query.order('amount', { ascending: false })
    else if (sort === 'lowest') query = query.order('amount', { ascending: true })
    else query = query.order('created_at', { ascending: false })

    const { data, error, count } = await query
    if (error) throw error

    res.json({ salaries: data, total: count })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch salaries.' })
  }
})

// ─── POST /api/salaries ────────────────────────────────────────────
app.post('/api/salaries', async (req, res) => {
  try {
    const body = req.body
    const err  = validateSalary(body)
    if (err) return res.status(400).json({ error: err })

    const payload = {
      role:       body.role.trim(),
      level:      body.level,
      company:    body.company?.trim() || null,
      country:    body.country.trim(),
      amount:     parseInt(body.amount),
      currency:   body.currency,
      total_comp: body.total_comp ? parseInt(body.total_comp) : null,
      years_exp:  parseInt(body.years_exp),
      industry:   body.industry || null,
      remote:     Boolean(body.remote),
      approved:   false, // manual review first
    }

    const { data, error } = await supabase.from('salaries').insert([payload]).select().single()
    if (error) throw error

    res.status(201).json({ id: data.id, message: 'Salary submitted — pending review.' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to submit salary.' })
  }
})

// ─── GET /api/stats ────────────────────────────────────────────────
app.get('/api/stats', async (req, res) => {
  try {
    const { count } = await supabase
      .from('salaries').select('*', { count: 'exact', head: true }).eq('approved', true)

    const { data: countries } = await supabase
      .from('salaries').select('country').eq('approved', true)

    const { data: roles } = await supabase
      .from('salaries').select('role').eq('approved', true)

    const uniqueCountries = new Set(countries?.map(c => c.country)).size
    const uniqueRoles     = new Set(roles?.map(r => r.role)).size

    res.json({ total: count || 0, countries: uniqueCountries || 0, roles: uniqueRoles || 0 })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Failed to fetch stats.' })
  }
})

// ─── Health check ──────────────────────────────────────────────────
app.get('/api/health', (_, res) => res.json({ status: 'ok', ts: new Date().toISOString() }))

app.listen(PORT, () => console.log(`PayPeek API running on :${PORT}`))
