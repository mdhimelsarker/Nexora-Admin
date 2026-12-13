import { useState, type FormEvent } from 'react'
import { Building2, Check, Clock3, Moon, Palette, Shield, Sun, UserRound, X } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { requireRepositorySuccess, showRepositoryError, type RepositoryActor } from '../../data/repositories/contracts'
import { Avatar, PageHeader } from '../../components/common/Common'
import { Button } from '../../components/ui/Button'
import { Card, CardContent } from '../../components/ui/Card'

type SettingsTab = 'Company' | 'Attendance' | 'Leave policies' | 'Appearance' | 'Profile'
const tabs: { title: SettingsTab; icon: typeof Building2 }[] = [
  { title: 'Company', icon: Building2 },
  { title: 'Attendance', icon: Clock3 },
  { title: 'Leave policies', icon: Shield },
  { title: 'Appearance', icon: Palette },
  { title: 'Profile', icon: UserRound },
]

export function SettingsPage() {
  const { data, repositories } = useDemoStore()
  const [tab, setTab] = useState<SettingsTab>('Company')
  const [saved, setSaved] = useState(false)
  const [newLeaveType, setNewLeaveType] = useState('')
  const [password, setPassword] = useState({ current: '', next: '', confirm: '' })
  const settings = data.settings

  function update<K extends keyof typeof settings>(key: K, value: (typeof settings)[K]) {
    void requireRepositorySuccess(repositories.settings.update(key, value))
      .then(() => setSaved(false))
      .catch(showRepositoryError)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const actor: RepositoryActor = { uid: 'demo-admin', displayName: settings.adminName }
    try {
      await requireRepositorySuccess(repositories.settings.recordSaved(tab, actor))
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2400)
    } catch (error) {
      showRepositoryError(error)
    }
  }

  function toggleDay(day: string) {
    update('workDays', settings.workDays.includes(day) ? settings.workDays.filter((item) => item !== day) : [...settings.workDays, day])
  }

  function addLeaveType() {
    const type = newLeaveType.trim()
    if (type && !settings.leaveTypes.some((item) => item.toLowerCase() === type.toLowerCase())) update('leaveTypes', [...settings.leaveTypes, type])
    setNewLeaveType('')
  }

  return (
    <>
      <PageHeader title="Workspace settings" description="Manage company preferences and your admin profile for this local demo." actions={<span className="demo-pill">BROWSER-LOCAL SETTINGS</span>} />
      <div className="settings-layout">
        <Card className="settings-nav-card">
          <div className="settings-nav">
            {tabs.map(({ title, icon: Icon }) => <button key={title} className={`settings-nav-item${tab === title ? ' active' : ''}`} onClick={() => setTab(title)}><Icon size={15} />{title}</button>)}
          </div>
          <div className="settings-nav-note"><Shield size={14} /><span>Preference changes are stored only in this browser.</span></div>
        </Card>
        <Card className="settings-panel">
          <div className="settings-panel-head"><div><h3>{tab}</h3><p>{tabDescription(tab)}</p></div></div>
          <CardContent>
            <form className="settings-form" onSubmit={save}>
              {tab === 'Company' && <CompanySettings settings={settings} update={update} />}
              {tab === 'Attendance' && <AttendanceSettings settings={settings} update={update} toggleDay={toggleDay} />}
              {tab === 'Leave policies' && <LeaveSettings settings={settings} update={update} addLeaveType={addLeaveType} newLeaveType={newLeaveType} setNewLeaveType={setNewLeaveType} />}
              {tab === 'Appearance' && <AppearanceSettings settings={settings} update={update} />}
              {tab === 'Profile' && <ProfileSettings settings={settings} update={update} password={password} setPassword={setPassword} />}
              <div className="settings-save-row"><span className={`settings-saved${saved ? ' visible' : ''}`}><Check size={13} /> Changes saved locally</span><Button type="submit">{saved ? 'Saved' : 'Save changes'}</Button></div>
            </form>
          </CardContent>
        </Card>
      </div>
      <div className="demo-footnote">These preferences control only the simulated frontend and do not modify any external service.</div>
    </>
  )
}

function tabDescription(tab: SettingsTab) {
  return {
    Company: 'Organization identity and contact information.',
    Attendance: 'Define office hours, working days and punctuality rules.',
    'Leave policies': 'Configure leave categories and sample allowance values.',
    Appearance: 'Set the look and feel of your workspace.',
    Profile: 'Manage your demo administrator profile.',
  }[tab]
}

type Settings = ReturnType<typeof useDemoStore>['data']['settings']
type UpdateSettings = <K extends keyof Settings>(key: K, value: Settings[K]) => void

function CompanySettings({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  return <div className="settings-section">
    <div className="company-brand-preview"><div className="brand-mark">N</div><div><strong>{settings.companyName}</strong><span>{settings.tagline}</span></div><span className="demo-caption">Brand preview</span></div>
    <div className="form-grid">
      <Field label="Company name"><input className="input-field" value={settings.companyName} onChange={(event) => update('companyName', event.target.value)} /></Field>
      <Field label="Tagline"><input className="input-field" value={settings.tagline} onChange={(event) => update('tagline', event.target.value)} /></Field>
      <Field label="Contact email"><input className="input-field" type="email" value={settings.companyEmail} onChange={(event) => update('companyEmail', event.target.value)} /></Field>
      <Field label="Contact phone"><input className="input-field" value={settings.companyPhone} onChange={(event) => update('companyPhone', event.target.value)} /></Field>
      <Field label="Office address" full><input className="input-field" value={settings.companyAddress} onChange={(event) => update('companyAddress', event.target.value)} /></Field>
    </div>
  </div>
}

function AttendanceSettings({ settings, update, toggleDay }: { settings: Settings; update: UpdateSettings; toggleDay: (day: string) => void }) {
  return <div className="settings-section">
    <div className="settings-block"><h4>Office hours</h4><p>Standard shift settings used by the attendance overview.</p><div className="form-grid">
      <Field label="Office start"><input className="input-field" type="time" value={settings.startTime} onChange={(event) => update('startTime', event.target.value)} /></Field>
      <Field label="Office end"><input className="input-field" type="time" value={settings.endTime} onChange={(event) => update('endTime', event.target.value)} /></Field>
      <Field label="Late threshold (minutes)"><input className="input-field" type="number" min="0" max="120" value={settings.lateThreshold} onChange={(event) => update('lateThreshold', Number(event.target.value))} /></Field>
      <Field label="Overtime after (hours)"><input className="input-field" type="number" min="1" max="24" value={settings.overtimeAfterHours} onChange={(event) => update('overtimeAfterHours', Number(event.target.value))} /></Field>
    </div></div>
    <div className="settings-block"><h4>Working days</h4><p>Select the organization's standard working week.</p><div className="weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <button key={day} type="button" className={`weekday${settings.workDays.includes(day) ? ' selected' : ''}`} onClick={() => toggleDay(day)}>{day}</button>)}</div></div>
  </div>
}

function LeaveSettings({ settings, update, addLeaveType, newLeaveType, setNewLeaveType }: { settings: Settings; update: UpdateSettings; addLeaveType: () => void; newLeaveType: string; setNewLeaveType: (value: string) => void }) {
  return <div className="settings-section">
    <div className="form-grid">
      <Field label="Annual leave allowance"><input className="input-field" type="number" min="0" value={settings.annualLeaveDays} onChange={(event) => update('annualLeaveDays', Number(event.target.value))} /></Field>
      <Field label="Sick leave allowance"><input className="input-field" type="number" min="0" value={settings.sickLeaveDays} onChange={(event) => update('sickLeaveDays', Number(event.target.value))} /></Field>
      <Field label="Casual leave allowance"><input className="input-field" type="number" min="0" value={settings.casualLeaveDays} onChange={(event) => update('casualLeaveDays', Number(event.target.value))} /></Field>
    </div>
    <div className="settings-block"><h4>Leave types</h4><p>Manage categories available in the demo leave register.</p>
      <div className="leave-type-list">{settings.leaveTypes.map((type) => <span className="leave-type-chip" key={type}>{type}<button type="button" aria-label={`Remove ${type}`} onClick={() => update('leaveTypes', settings.leaveTypes.filter((item) => item !== type))}><X size={12} /></button></span>)}</div>
      <div className="add-type-form"><input className="input-field" value={newLeaveType} onChange={(event) => setNewLeaveType(event.target.value)} placeholder="Add leave type..." /><Button size="small" type="button" onClick={addLeaveType}><Check size={12} /> Add type</Button></div>
    </div>
  </div>
}

function AppearanceSettings({ settings, update }: { settings: Settings; update: UpdateSettings }) {
  const accents = ['#2878D0', '#7865D8', '#168A80', '#C76A34']
  return <div className="settings-section">
    <div className="settings-block"><h4>Color mode</h4><p>Switch between a light and dark interface.</p><div className="theme-options">
      <button type="button" className={`theme-option${settings.theme === 'light' ? ' selected' : ''}`} onClick={() => update('theme', 'light')}><Sun size={16} /><span>Light</span>{settings.theme === 'light' && <Check size={13} />}</button>
      <button type="button" className={`theme-option${settings.theme === 'dark' ? ' selected' : ''}`} onClick={() => update('theme', 'dark')}><Moon size={16} /><span>Dark</span>{settings.theme === 'dark' && <Check size={13} />}</button>
    </div></div>
    <div className="settings-block"><h4>Accent color</h4><p>Choose an accent for buttons and highlights.</p><div className="accent-options">{accents.map((color) => <button type="button" key={color} aria-label={`Set accent ${color}`} title={color} className={`accent-swatch${settings.accent.toLowerCase() === color.toLowerCase() ? ' selected' : ''}`} style={{ background: color }} onClick={() => update('accent', color)} />)}</div></div>
    <div className="appearance-preview"><span className="demo-pill">PREVIEW</span><strong>Workspace preview</strong><Button size="small">Primary action</Button></div>
  </div>
}

function ProfileSettings({ settings, update, password, setPassword }: { settings: Settings; update: UpdateSettings; password: { current: string; next: string; confirm: string }; setPassword: (value: { current: string; next: string; confirm: string }) => void }) {
  return <div className="settings-section">
    <div className="profile-edit-head"><Avatar name={settings.adminName} /><div><strong>{settings.adminName}</strong><span>Workspace administrator · Demo profile</span></div><Button type="button" variant="outline" size="small" onClick={() => setPassword({ ...password, current: '', next: '', confirm: '' })}>Reset form</Button></div>
    <div className="form-grid">
      <Field label="Admin name"><input className="input-field" value={settings.adminName} onChange={(event) => update('adminName', event.target.value)} /></Field>
      <Field label="Email address"><input className="input-field" type="email" value={settings.adminEmail} onChange={(event) => update('adminEmail', event.target.value)} /></Field>
    </div>
    <div className="settings-block"><h4>Password</h4><p>Password controls are visual only and do not change a real account.</p><div className="form-grid">
      <Field label="Current password"><input className="input-field" type="password" value={password.current} onChange={(event) => setPassword({ ...password, current: event.target.value })} /></Field>
      <span />
      <Field label="New password"><input className="input-field" type="password" value={password.next} onChange={(event) => setPassword({ ...password, next: event.target.value })} /></Field>
      <Field label="Confirm new password"><input className="input-field" type="password" value={password.confirm} onChange={(event) => setPassword({ ...password, confirm: event.target.value })} /></Field>
    </div></div>
  </div>
}

function Field({ label, children, full = false }: { label: string; children: React.ReactNode; full?: boolean }) {
  return <label className={`form-field${full ? ' full' : ''}`}><span className="field-label">{label}</span>{children}</label>
}
