import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Button } from '../design/Button'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { type AuthClient, createAuthClient, formatWait } from './client'
import { PinPad } from './PinPad'
import './auth.css'

type Phase = 'checking' | 'ready' | 'unreachable' | 'login' | 'setup' | 'setup-off'

const SignOutContext = createContext<(() => void) | null>(null)

/** Ends this device's session and returns to the PIN screen. */
export function useSignOut(): () => void {
  const signOut = useContext(SignOutContext)
  if (!signOut) throw new Error('useSignOut must be used inside <AuthGate>')
  return signOut
}

const defaultClient = createAuthClient()

export interface AuthGateProps {
  children: ReactNode
  client?: AuthClient
}

/**
 * Keeps the app behind the PIN. A device that has signed in before opens straight into the app,
 * with or without a connection, and is checked with the server in the background. Only a new
 * device needs a connection, once, to sign in.
 */
export function AuthGate({ children, client = defaultClient }: AuthGateProps) {
  const [phase, setPhase] = useState<Phase>(() => (client.remembered() ? 'ready' : 'checking'))

  const check = useCallback(async () => {
    const result = await client.status()
    if (result.kind === 'unreachable') {
      // A remembered device keeps working offline. A new one has nothing to show yet.
      setPhase((current) => (current === 'ready' ? 'ready' : 'unreachable'))
      return
    }
    if (result.signedIn) setPhase('ready')
    else if (result.setupRequired) setPhase(result.setupAvailable ? 'setup' : 'setup-off')
    else setPhase('login')
  }, [client])

  useEffect(() => {
    void check()
  }, [check])
  // A session can end while the app sits open (a long sleep, or signed out elsewhere). Look again
  // whenever the app comes back into view or the connection returns. Offline answers change nothing.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === 'visible') void check()
    }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [check])

  const signOut = useCallback(() => {
    void client.logout().then(() => setPhase('login'))
  }, [client])

  const context = useMemo(() => signOut, [signOut])

  if (phase === 'ready')
    return <SignOutContext.Provider value={context}>{children}</SignOutContext.Provider>

  return (
    <main className="fx-auth">
      {phase === 'checking' ? (
        <AuthFrame subtitle="Opening FlexHub">
          <Text role="status" tone="graphite">
            Opening FlexHub
          </Text>
        </AuthFrame>
      ) : phase === 'unreachable' ? (
        <Unreachable onRetry={() => void check()} />
      ) : phase === 'login' ? (
        <Login
          client={client}
          onSignedIn={() => setPhase('ready')}
          onNeedsSetup={() => void check()}
        />
      ) : phase === 'setup-off' ? (
        <SetupOff />
      ) : (
        <Setup
          client={client}
          onSignedIn={() => setPhase('ready')}
          onAlreadySetUp={() => setPhase('login')}
        />
      )}
    </main>
  )
}
/** The name on the red block, as on every sign-in screen. */
const WORD = 'FlexHub'
/**
 * Every sign-in screen without a keypad: the red block with the name and a line under it, and what
 * the screen is about below it.
 */
function AuthFrame({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  return (
    <>
      <section className="fx-auth__hero">
        <p className="fx-auth__word" aria-hidden="true">
          {WORD}
        </p>
        <p className="fx-auth__subtitle">{subtitle}</p>
        <span className="fx-auth__team">Fulfillment</span>
      </section>
      <div className="fx-auth__body">
        <div className="fx-auth__panel">{children}</div>
      </div>
    </>
  )
}

function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <AuthFrame subtitle="No connection right now.">
      <Text as="h1" variant="title2">
        Connect to sign in
      </Text>
      <Text tone="graphite">
        FlexHub needs a connection the first time you use it on this device. After that it works
        without one.
      </Text>
      <Button variant="primary" onClick={onRetry}>
        Try again
      </Button>
    </AuthFrame>
  )
}

function SetupOff() {
  return (
    <AuthFrame subtitle="One step before the first sign-in.">
      <Text as="h1" variant="title2">
        Setup is not switched on
      </Text>
      <Text tone="graphite">
        This copy of FlexHub has no setup code yet. In Railway, add a SETUP_CODE variable of at
        least 12 characters to the web service, wait for it to redeploy, then reload this page.
      </Text>
    </AuthFrame>
  )
}

interface LoginProps {
  client: AuthClient
  onSignedIn: () => void
  onNeedsSetup: () => void
}

function Login({ client, onSignedIn, onNeedsSetup }: LoginProps) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [lockedUntil, setLockedUntil] = useState<number | null>(null)
  const [, tick] = useState(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // While locked, count down once a second and open the keypad again when the wait is over.
  useEffect(() => {
    if (lockedUntil === null) return
    const timer = setInterval(() => {
      if (Date.now() >= lockedUntil) {
        setLockedUntil(null)
        setError('')
      } else {
        tick((n) => n + 1)
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [lockedUntil])

  const submit = async (pin: string) => {
    setBusy(true)
    setError('')
    const result = await client.login(pin)
    if (!mounted.current) return
    setBusy(false)
    switch (result.kind) {
      case 'signed-in':
        return onSignedIn()
      case 'setup-required':
        return onNeedsSetup()
      case 'wrong-pin':
        return setError(
          `Wrong PIN. ${result.triesLeft} ${result.triesLeft === 1 ? 'try' : 'tries'} left.`,
        )
      case 'locked':
        return setLockedUntil(Date.now() + result.retryAfterSeconds * 1000)
      case 'unreachable':
        return setError('No connection. Connect and try again.')
      default:
        return setError('Something went wrong. Try again.')
    }
  }

  const waitLeft =
    lockedUntil === null ? 0 : Math.max(1, Math.ceil((lockedUntil - Date.now()) / 1000))
  const shown =
    lockedUntil === null ? error : `Too many tries. Try again in ${formatWait(waitLeft)}.`

  return (
    <>
      <PinPad
        heading={<h1 className="fx-auth__word">{WORD}</h1>}
        subtitle="Enter your PIN to start the day."
        label="Enter your PIN"
        onComplete={(pin) => void submit(pin)}
        error={shown}
        disabled={busy || lockedUntil !== null}
        checking={busy}
      />
    </>
  )
}

interface SetupProps {
  client: AuthClient
  onSignedIn: () => void
  onAlreadySetUp: () => void
}

type SetupStep = 'code' | 'choose' | 'confirm'

function Setup({ client, onSignedIn, onAlreadySetUp }: SetupProps) {
  const [step, setStep] = useState<SetupStep>('code')
  const [code, setCode] = useState('')
  const [first, setFirst] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const finish = async (pin: string) => {
    if (pin !== first) {
      setFirst('')
      setError("Those PINs didn't match. Choose again.")
      setStep('choose')
      return
    }
    setBusy(true)
    setError('')
    const result = await client.setup(code.trim(), pin)
    setBusy(false)
    switch (result.kind) {
      case 'signed-in':
        return onSignedIn()
      case 'already-set-up':
        return onAlreadySetUp()
      case 'bad-code':
        setError("That setup code isn't right. Check it in Railway and try again.")
        return setStep('code')
      case 'unreachable':
        return setError('No connection. Connect and try again.')
      default:
        return setError('Something went wrong. Try again.')
    }
  }

  if (step === 'code') {
    return (
      <AuthFrame subtitle="Set up the PIN for every device.">
        <form
          className="fx-auth__form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!code.trim()) return setError('Enter the setup code.')
            setError('')
            setStep('choose')
          }}
        >
          <Text as="h1" variant="title2">
            Set up FlexHub
          </Text>
          <Text tone="graphite">Create the PIN you will use on your phone and tablet.</Text>
          <TextField
            label="Setup code"
            hint="Find it in Railway: your web service, Variables, SETUP_CODE."
            value={code}
            onChange={setCode}
            error={error || undefined}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <Button type="submit" variant="primary" size="primary" fullWidth>
            Continue
          </Button>
        </form>
      </AuthFrame>
    )
  }

  return (
    <>
      <PinPad
        key={step}
        heading={
          <>
            <p className="fx-auth__word" aria-hidden="true">
              {WORD}
            </p>
            <h1 className="fx-visually-hidden">Set up FlexHub</h1>
          </>
        }
        subtitle={
          step === 'choose' ? 'Choose a 6-digit PIN for every device.' : 'Enter the same PIN again.'
        }
        label={step === 'choose' ? 'Choose a 6-digit PIN' : 'Enter the PIN again'}
        error={error}
        disabled={busy}
        onComplete={(pin) => {
          if (step === 'choose') {
            setFirst(pin)
            setError('')
            setStep('confirm')
          } else {
            void finish(pin)
          }
        }}
      />
    </>
  )
}
