import { useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react'
import PixelComputer from './PixelComputer'
import { api, errorMessage } from '../api'
import type { User } from '../types'
import { Brand, Notice, Spinner } from './UI'

export default function Login({
  onLogin,
  message,
  onPreview,
}: {
  onLogin: (user: User) => void
  message?: string
  onPreview: () => void
}) {
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [help, setHelp] = useState(false)
  const [registering, setRegistering] = useState(false)
  const [loginAccount, setLoginAccount] = useState('')
  const [registrationMessage, setRegistrationMessage] = useState('')

  function changeMode(register: boolean) {
    setRegistering(register)
    setError('')
    setHelp(false)
    setShowPassword(false)
    setRegistrationMessage('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget,
      values = new FormData(form)
    setError('')
    setBusy(true)
    try {
      const password = values.get('password')
      if (registering) {
        const email = String(values.get('email')).trim()
        await api('/auth/register', {
          method: 'POST',
          body: { email, username: String(values.get('username')).trim(), password },
          sessionCheck: false,
        })
        setLoginAccount(email)
        changeMode(false)
        setRegistrationMessage('账号已创建，请使用邮箱和密码登录。')
        return
      }
      const account = String(values.get('account')).trim()
      const user = await api<User>('/auth/login', {
        method: 'POST',
        body: account.includes('@')
          ? { email: account, password }
          : { username: account, password },
        sessionCheck: false,
      })
      form.reset()
      onLogin(user)
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login-page">
      <section className="login-story" aria-label="Academic Assistant 学业助手介绍">
        <Brand />
        <div className="story-copy">
          <h1>
            让学习，
            <br />
            回到自己的<span className="blue-text">节奏。</span>
          </h1>
          <p>
            课程、任务，还有突然闪过的好想法。
            <br />
            在这个小小的工作站里，都有自己的位置。
          </p>
        </div>
        <div className="retro-login-art" aria-hidden="true">
          <PixelComputer happy />
        </div>
      </section>
      <section className="login-main">
        <div className="login-top">
          <button className="text-button" onClick={() => setHelp(!help)} type="button">
            需要帮助 <ArrowRight size={14} />
          </button>
        </div>
        <div className="login-form-wrap">
          <h2>{registering ? '创建账号' : '欢迎回来'}</h2>
          <p className="login-subtitle">
            {registering ? '填写邮箱、用户名和密码即可注册。' : '新的一天，从清晰的安排开始。'}
          </p>
          {!registering && message && !error && !registrationMessage && <Notice>{message}</Notice>}
          {registrationMessage && !error && <Notice tone="success">{registrationMessage}</Notice>}
          {help && (
            <Notice onClose={() => setHelp(false)}>
              注册后使用邮箱登录，旧账号也可继续使用用户名。如需重置密码，请联系管理员。学校账号可在登录后连接。
            </Notice>
          )}
          <form
            key={registering ? 'register' : 'login'}
            className="login-form"
            onSubmit={submit}
            aria-busy={busy}
          >
            {registering && (
              <>
                <label htmlFor="email">邮箱</label>
                <div className="input-with-icon">
                  <UserRound size={18} />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    disabled={busy}
                  />
                </div>
              </>
            )}
            <label htmlFor={registering ? 'username' : 'account'}>
              {registering ? '用户名' : '账号'}
            </label>
            <div className="input-with-icon">
              <UserRound size={18} />
              <input
                id={registering ? 'username' : 'account'}
                name={registering ? 'username' : 'account'}
                defaultValue={registering ? '' : loginAccount}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                minLength={registering ? 3 : undefined}
                maxLength={registering ? 32 : 254}
                placeholder={registering ? '3–32 位字母、数字或 ._-' : '请输入邮箱或原有用户名'}
                disabled={busy}
              />
            </div>
            <div className="label-line">
              <label htmlFor="password">密码</label>
              {!registering && (
                <button type="button" className="text-button" onClick={() => setHelp(true)}>
                  忘记密码？
                </button>
              )}
            </div>
            <div className="input-with-icon">
              <LockKeyhole size={18} />
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={registering ? 'new-password' : 'current-password'}
                required
                maxLength={72}
                placeholder={registering ? '12–72 字节' : '请输入密码'}
                disabled={busy}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            <button className="button button-primary login-submit" disabled={busy} type="submit">
              {busy ? (
                <>
                  <Spinner />
                  {registering ? '正在注册' : '正在登录'}
                </>
              ) : (
                <>
                  {registering ? '注册' : '登录'} <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>
          <div className="login-separator">
            <span />
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => changeMode(!registering)}
            >
              {registering ? '返回登录' : '注册新账号'} <ArrowRight size={14} />
            </button>
            <span />
          </div>
          <button
            className="button preview-entry"
            type="button"
            onClick={onPreview}
            disabled={busy}
          >
            先体验工作台 <ArrowRight size={16} />
          </button>
          <p className="preview-entry-note">无需登录 · 本地示例数据</p>
          <div className="first-time-note">
            <span className="note-dot" />
            <p>
              登录后，我们会带你连接学习平台，
              <br />
              设置学期和专属时间表。
            </p>
          </div>
        </div>
        <footer className="login-footer">
          <LockKeyhole size={13} />
          <span>你的连接和学业数据，始终属于你。</span>
        </footer>
      </section>
    </main>
  )
}
