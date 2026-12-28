// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthGate, useSignOut } from './AuthGate'
import { type AuthClient, SIGNED_IN_KEY } from './client'
import { PinPad } from './PinPad'

afterEach(cleanup)
beforeEach(() => {
  localStorage.clear()
  vi.useRealTimers()
})

function Pad(props: { onComplete?: (pin: string) => void; error?: string; disabled?: boolean }) {
  return (
    <PinPad
      label="Enter your PIN"
      onComplete={props.onComplete ?? (() => {})}
      error={props.error}
      disabled={props.disabled}
    />
  )
}

describe('PinPad', () => {
  it('lights a key typed on the keyboard for a blink only, so the digits cannot be followed', async () => {
    vi.useFakeTimers()
    render(<Pad />)
    fireEvent.keyDown(document, { key: '5' })
    expect(screen.getByRole('button', { name: '5' }).dataset.lit).toBe('true')
    act(() => vi.advanceTimersByTime(130))
    expect(screen.getByRole('button', { name: '5' }).dataset.lit).toBeUndefined()
    // One at a time: the next key takes the light from the last.
    fireEvent.keyDown(document, { key: '7' })
    fireEvent.keyDown(document, { key: 'Backspace' })
    expect(screen.getByRole('button', { name: '7' }).dataset.lit).toBeUndefined()
    expect(screen.getByRole('button', { name: 'Delete last digit' }).dataset.lit).toBe('true')
    act(() => vi.advanceTimersByTime(130))
    expect(document.querySelectorAll('[data-lit]')).toHaveLength(0)
    vi.useRealTimers()
  })
  it('has the ten digits and a delete key, all large and labeled', () => {
    render(<Pad />)
    for (const digit of '0123456789') {
      expect(screen.getByRole('button', { name: digit })).toBeTruthy()
    }
    expect(screen.getByRole('button', { name: 'Delete last digit' })).toBeTruthy()
  })

  it('shows how many digits are in without ever showing them', async () => {
    const user = userEvent.setup()
    render(<Pad />)
    expect(screen.getByRole('status').textContent).toBe('0 of 6 digits')
    await user.click(screen.getByRole('button', { name: '2' }))
    await user.click(screen.getByRole('button', { name: '4' }))
    expect(screen.getByRole('status').textContent).toBe('2 of 6 digits')
    expect(document.body.textContent).not.toMatch(/24(?!\s)/) // the digits are not echoed
  })

  it('submits by itself on the sixth digit', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    render(<Pad onComplete={onComplete} />)
    for (const d of '24681') await user.click(screen.getByRole('button', { name: d }))
    expect(onComplete).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '0' }))
    expect(onComplete).toHaveBeenCalledWith('246810')
  })

  it('clears itself after submitting, ready for another try', async () => {
    const user = userEvent.setup()
    render(<Pad onComplete={() => {}} />)
    for (const d of '246810') await user.click(screen.getByRole('button', { name: d }))
    expect(screen.getByRole('status').textContent).toBe('0 of 6 digits')
  })

  it('deletes the last digit', async () => {
    const user = userEvent.setup()
    render(<Pad />)
    await user.click(screen.getByRole('button', { name: '1' }))
    await user.click(screen.getByRole('button', { name: '2' }))
    await user.click(screen.getByRole('button', { name: 'Delete last digit' }))
    expect(screen.getByRole('status').textContent).toBe('1 of 6 digits')
    await user.click(screen.getByRole('button', { name: 'Delete last digit' }))
    await user.click(screen.getByRole('button', { name: 'Delete last digit' }))
    expect(screen.getByRole('status').textContent).toBe('0 of 6 digits')
  })

  it('accepts a physical keyboard: digits, Backspace', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    render(<Pad onComplete={onComplete} />)
    await user.keyboard('2468')
    expect(screen.getByRole('status').textContent).toBe('4 of 6 digits')
    await user.keyboard('{Backspace}')
    expect(screen.getByRole('status').textContent).toBe('3 of 6 digits')
    await user.keyboard('810')
    expect(onComplete).toHaveBeenCalledWith('246810')
  })

  it('does not drop digits typed faster than the screen redraws', () => {
    const onComplete = vi.fn()
    render(<Pad onComplete={onComplete} />)
    // Six key presses in the same instant, with no chance for a re-render in between.
    for (const key of '246810') fireEvent.keyDown(document.body, { key })
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete).toHaveBeenCalledWith('246810')
  })

  it('does not drop deletes typed in the same instant either', () => {
    const onComplete = vi.fn()
    render(<Pad onComplete={onComplete} />)
    for (const key of ['1', '2', '3', 'Backspace', 'Backspace', '9', '9', '9', '9', '9']) {
      fireEvent.keyDown(document.body, { key })
    }
    expect(onComplete).toHaveBeenCalledWith('199999')
  })

  it('ignores keys that are not digits', async () => {
    const user = userEvent.setup()
    render(<Pad />)
    await user.keyboard('ab-+ ')
    expect(screen.getByRole('status').textContent).toBe('0 of 6 digits')
  })

  it('announces an error and starts over', () => {
    render(<Pad error="Wrong PIN. 3 tries left." />)
    expect(screen.getByRole('alert').textContent).toBe('Wrong PIN. 3 tries left.')
  })

  it('does nothing while disabled', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    render(<Pad onComplete={onComplete} disabled />)
    await user.click(screen.getByRole('button', { name: '1' }))
    await user.keyboard('123456')
    expect(onComplete).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: '1' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('is named by its label', () => {
    render(<Pad />)
    expect(screen.getByRole('group', { name: 'Enter your PIN' })).toBeTruthy()
  })
})

type Overrides = Partial<{ [K in keyof AuthClient]: AuthClient[K] }>

function fakeClient(overrides: Overrides = {}): AuthClient {
  return {
    remembered: () => localStorage.getItem(SIGNED_IN_KEY) === '1',
    forget: () => localStorage.removeItem(SIGNED_IN_KEY),
    status: async () => ({
      kind: 'known',
      setupRequired: false,
      setupAvailable: false,
      signedIn: false,
    }),
    login: async () => ({ kind: 'signed-in' }),
    setup: async () => ({ kind: 'signed-in' }),
    logout: async () => {},
    ...overrides,
  }
}

const App = () => <p>the app</p>

describe('AuthGate', () => {
  it('opens the app straight away on a device that has signed in before, even offline', async () => {
    localStorage.setItem(SIGNED_IN_KEY, '1')
    const client = fakeClient({ status: async () => ({ kind: 'unreachable' }) })
    render(
      <AuthGate client={client}>
        <App />
      </AuthGate>,
    )
    expect(screen.getByText('the app')).toBeTruthy()
    await act(async () => {})
    expect(screen.getByText('the app')).toBeTruthy()
  })

  it('sends a remembered device to the PIN screen if the server says the session ended', async () => {
    localStorage.setItem(SIGNED_IN_KEY, '1')
    const client = fakeClient({
      status: async () => {
        localStorage.removeItem(SIGNED_IN_KEY)
        return { kind: 'known', setupRequired: false, setupAvailable: false, signedIn: false }
      },
    })
    render(
      <AuthGate client={client}>
        <App />
      </AuthGate>,
    )
    expect(await screen.findByRole('group', { name: 'Enter your PIN' })).toBeTruthy()
    expect(screen.queryByText('the app')).toBeNull()
  })

  it('asks a new device for the PIN', async () => {
    render(
      <AuthGate client={fakeClient()}>
        <App />
      </AuthGate>,
    )
    expect(await screen.findByRole('group', { name: 'Enter your PIN' })).toBeTruthy()
    expect(screen.queryByText('the app')).toBeNull()
  })

  it('shows nothing of the app while it checks', () => {
    const client = fakeClient({ status: () => new Promise(() => {}) })
    render(
      <AuthGate client={client}>
        <App />
      </AuthGate>,
    )
    expect(screen.queryByText('the app')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Opening FlexHub')
  })

  it('tells a new device that has no connection that it must connect once', async () => {
    const client = fakeClient({ status: async () => ({ kind: 'unreachable' }) })
    render(
      <AuthGate client={client}>
        <App />
      </AuthGate>,
    )
    expect(await screen.findByRole('heading', { name: 'Connect to sign in' })).toBeTruthy()
    expect(screen.getByText(/needs a connection the first time/)).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Enter your PIN' })).toBeNull()
  })

  it('can retry the connection from that screen', async () => {
    const user = userEvent.setup()
    const status = vi.fn().mockResolvedValueOnce({ kind: 'unreachable' }).mockResolvedValue({
      kind: 'known',
      setupRequired: false,
      setupAvailable: false,
      signedIn: false,
    })
    render(
      <AuthGate client={fakeClient({ status })}>
        <App />
      </AuthGate>,
    )
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('group', { name: 'Enter your PIN' })).toBeTruthy()
  })

  it('lets the app in after the right PIN', async () => {
    const user = userEvent.setup()
    const login = vi.fn(async () => ({ kind: 'signed-in' }) as const)
    render(
      <AuthGate client={fakeClient({ login })}>
        <App />
      </AuthGate>,
    )
    await screen.findByRole('group', { name: 'Enter your PIN' })
    for (const d of '246810') await user.click(screen.getByRole('button', { name: d }))
    expect(login).toHaveBeenCalledWith('246810')
    expect(await screen.findByText('the app')).toBeTruthy()
  })

  it('says how many tries are left after a wrong PIN, and clears the dots', async () => {
    const user = userEvent.setup()
    const login = vi.fn(async () => ({ kind: 'wrong-pin', triesLeft: 3 }) as const)
    render(
      <AuthGate client={fakeClient({ login })}>
        <App />
      </AuthGate>,
    )
    await screen.findByRole('group', { name: 'Enter your PIN' })
    for (const d of '000000') await user.click(screen.getByRole('button', { name: d }))
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong PIN. 3 tries left.')
    expect(screen.getByRole('status').textContent).toBe('0 of 6 digits')
    expect(screen.queryByText('the app')).toBeNull()
  })

  it('says "1 try left" in the singular', async () => {
    const user = userEvent.setup()
    const login = vi.fn(async () => ({ kind: 'wrong-pin', triesLeft: 1 }) as const)
    render(
      <AuthGate client={fakeClient({ login })}>
        <App />
      </AuthGate>,
    )
    await screen.findByRole('group', { name: 'Enter your PIN' })
    for (const d of '000000') await user.click(screen.getByRole('button', { name: d }))
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong PIN. 1 try left.')
  })

  it('locks the keypad during a lockout and counts down', async () => {
    const user = userEvent.setup()
    const login = vi.fn(async () => ({ kind: 'locked', retryAfterSeconds: 60 }) as const)
    render(
      <AuthGate client={fakeClient({ login })}>
        <App />
      </AuthGate>,
    )
    await screen.findByRole('group', { name: 'Enter your PIN' })
    for (const d of '000000') await user.click(screen.getByRole('button', { name: d }))
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Too many tries. Try again in 1 minute.',
    )
    expect((screen.getByRole('button', { name: '1' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('unlocks the keypad when the wait is over', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const login = vi.fn(async () => ({ kind: 'locked', retryAfterSeconds: 3 }) as const)
    render(
      <AuthGate client={fakeClient({ login })}>
        <App />
      </AuthGate>,
    )
    await screen.findByRole('group', { name: 'Enter your PIN' })
    for (const d of '000000') await user.click(screen.getByRole('button', { name: d }))
    await screen.findByRole('alert')
    await act(async () => {
      vi.advanceTimersByTime(3500)
    })
    await waitFor(() =>
      expect((screen.getByRole('button', { name: '1' }) as HTMLButtonElement).disabled).toBe(false),
    )
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says there is no connection if the PIN cannot be checked', async () => {
    const user = userEvent.setup()
    const login = vi.fn(async () => ({ kind: 'unreachable' }) as const)
    render(
      <AuthGate client={fakeClient({ login })}>
        <App />
      </AuthGate>,
    )
    await screen.findByRole('group', { name: 'Enter your PIN' })
    for (const d of '246810') await user.click(screen.getByRole('button', { name: d }))
    expect((await screen.findByRole('alert')).textContent).toBe(
      'No connection. Connect and try again.',
    )
  })
})

describe('first-run setup', () => {
  const needsSetup = () =>
    fakeClient({
      status: async () => ({
        kind: 'known',
        setupRequired: true,
        setupAvailable: true,
        signedIn: false,
      }),
    })

  it('starts by asking for the setup code', async () => {
    render(
      <AuthGate client={needsSetup()}>
        <App />
      </AuthGate>,
    )
    expect(await screen.findByRole('heading', { name: 'Set up FlexHub' })).toBeTruthy()
    expect(screen.getByLabelText('Setup code')).toBeTruthy()
    expect(screen.getByText(/Railway/)).toBeTruthy()
  })

  it('explains when setup is switched off on the server', async () => {
    const client = fakeClient({
      status: async () => ({
        kind: 'known',
        setupRequired: true,
        setupAvailable: false,
        signedIn: false,
      }),
    })
    render(
      <AuthGate client={client}>
        <App />
      </AuthGate>,
    )
    expect(await screen.findByRole('heading', { name: 'Setup is not switched on' })).toBeTruthy()
    expect(screen.getByText(/SETUP_CODE/)).toBeTruthy()
  })

  it('asks for the PIN twice, then creates the account and opens the app', async () => {
    const user = userEvent.setup()
    const setup = vi.fn(async () => ({ kind: 'signed-in' }) as const)
    render(
      <AuthGate client={fakeClient({ ...needsSetup(), setup })}>
        <App />
      </AuthGate>,
    )
    await user.type(await screen.findByLabelText('Setup code'), 'my-setup-code-123')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByRole('group', { name: 'Choose a 6-digit PIN' })).toBeTruthy()
    for (const d of '246810') await user.click(screen.getByRole('button', { name: d }))
    expect(await screen.findByRole('group', { name: 'Enter the PIN again' })).toBeTruthy()
    for (const d of '246810') await user.click(screen.getByRole('button', { name: d }))

    expect(setup).toHaveBeenCalledWith('my-setup-code-123', '246810')
    expect(await screen.findByText('the app')).toBeTruthy()
  })

  it('sends you back to choose again if the two PINs differ', async () => {
    const user = userEvent.setup()
    const setup = vi.fn(async () => ({ kind: 'signed-in' }) as const)
    render(
      <AuthGate client={fakeClient({ ...needsSetup(), setup })}>
        <App />
      </AuthGate>,
    )
    await user.type(await screen.findByLabelText('Setup code'), 'my-setup-code-123')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('group', { name: 'Choose a 6-digit PIN' })
    for (const d of '246810') await user.click(screen.getByRole('button', { name: d }))
    await screen.findByRole('group', { name: 'Enter the PIN again' })
    for (const d of '111111') await user.click(screen.getByRole('button', { name: d }))
    expect(await screen.findByRole('group', { name: 'Choose a 6-digit PIN' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe("Those PINs didn't match. Choose again.")
    expect(setup).not.toHaveBeenCalled()
  })

  it('returns to the code step when the server rejects the code', async () => {
    const user = userEvent.setup()
    const setup = vi.fn(async () => ({ kind: 'bad-code' }) as const)
    render(
      <AuthGate client={fakeClient({ ...needsSetup(), setup })}>
        <App />
      </AuthGate>,
    )
    await user.type(await screen.findByLabelText('Setup code'), 'wrong-code-12345')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('group', { name: 'Choose a 6-digit PIN' })
    for (const d of '246810') await user.click(screen.getByRole('button', { name: d }))
    await screen.findByRole('group', { name: 'Enter the PIN again' })
    for (const d of '246810') await user.click(screen.getByRole('button', { name: d }))
    expect(await screen.findByLabelText('Setup code')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe(
      "That setup code isn't right. Check it in Railway and try again.",
    )
  })

  it('does not continue without a setup code', async () => {
    const user = userEvent.setup()
    render(
      <AuthGate client={needsSetup()}>
        <App />
      </AuthGate>,
    )
    await screen.findByLabelText('Setup code')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('alert').textContent).toBe('Enter the setup code.')
    expect(screen.queryByRole('group', { name: 'Choose a 6-digit PIN' })).toBeNull()
  })
})

function SignOutButton() {
  const signOut = useSignOut()
  return (
    <button type="button" onClick={signOut}>
      out
    </button>
  )
}

describe('sign out', () => {
  it('is wired through the gate', async () => {
    const logout = vi.fn(async () => {})
    localStorage.setItem(SIGNED_IN_KEY, '1')
    const status = async () =>
      ({ kind: 'known', setupRequired: false, setupAvailable: false, signedIn: true }) as const
    render(
      <AuthGate client={fakeClient({ logout, status })}>
        <SignOutButton />
      </AuthGate>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'out' }))
    expect(logout).toHaveBeenCalled()
    expect(await screen.findByRole('group', { name: 'Enter your PIN' })).toBeTruthy()
  })
})
