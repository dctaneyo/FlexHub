import { describe, expect, it } from 'vitest'
import { loadEnv } from './env'

describe('loadEnv', () => {
  it('applies defaults in development without a database', () => {
    const env = loadEnv({})
    expect(env.PORT).toBe(3000)
    expect(env.NODE_ENV).toBe('development')
    expect(env.DATABASE_URL).toBeUndefined()
  })

  it('reads the port Railway provides', () => {
    expect(loadEnv({ PORT: '8080' }).PORT).toBe(8080)
  })

  it('treats empty strings as unset', () => {
    expect(loadEnv({ PORT: '', DATABASE_URL: '' }).DATABASE_URL).toBeUndefined()
  })

  it('requires DATABASE_URL in production', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/)
    expect(
      loadEnv({ NODE_ENV: 'production', DATABASE_URL: 'postgres://u:p@h/db' }).DATABASE_URL,
    ).toBe('postgres://u:p@h/db')
  })

  it('reads an optional setup code and insists it is long enough', () => {
    expect(loadEnv({}).SETUP_CODE).toBeUndefined()
    expect(loadEnv({ SETUP_CODE: '' }).SETUP_CODE).toBeUndefined()
    expect(loadEnv({ SETUP_CODE: 'a-long-enough-code' }).SETUP_CODE).toBe('a-long-enough-code')
    expect(() => loadEnv({ SETUP_CODE: 'short' })).toThrow(/SETUP_CODE/)
  })

  it('rejects an invalid port', () => {
    expect(() => loadEnv({ PORT: 'abc' })).toThrow()
  })
})
