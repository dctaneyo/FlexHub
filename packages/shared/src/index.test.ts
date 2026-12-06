import { describe, expect, it } from 'vitest'
import { parseClientMessage } from './index'

describe('parseClientMessage', () => {
  it('accepts a well-formed echo message', () => {
    expect(parseClientMessage('{"type":"echo","payload":"hi"}')).toEqual({
      type: 'echo',
      payload: 'hi',
    })
  })

  it('rejects invalid JSON', () => {
    expect(parseClientMessage('not json')).toBeNull()
  })

  it('rejects unknown types and wrong payload types', () => {
    expect(parseClientMessage('{"type":"nope"}')).toBeNull()
    expect(parseClientMessage('{"type":"echo","payload":5}')).toBeNull()
    expect(parseClientMessage('null')).toBeNull()
  })
})
