/**
 * Discord message building for support-conversation events.
 */
import { describe, it, expect } from 'vitest'
import { buildDiscordMessage } from '../message'
import type { EventData } from '@/lib/server/events/types'
import { allOnPrimary } from '@/lib/shared/section-links'

const ROOT_URL = 'https://feedback.example.com'
const links = allOnPrimary(ROOT_URL)

const envelope = {
  id: 'evt_1',
  timestamp: '2026-07-21T12:00:00.000Z',
  actor: { type: 'user' as const, id: 'principal_1', name: 'Test User' },
}

const conversationRef = {
  id: 'conv_123',
  status: 'open' as const,
  channel: 'messenger' as const,
  priority: 'none' as const,
}

function conversationCreated(overrides: Record<string, unknown> = {}): EventData {
  return {
    ...envelope,
    type: 'conversation.created',
    data: {
      conversation: {
        ...conversationRef,
        subject: 'Cannot log in on my tablet',
        visitorPrincipalId: 'principal_2',
        visitorEmail: 'vera@example.com',
        assignedAgentPrincipalId: null,
        createdAt: '2026-07-21T12:00:00.000Z',
        lastMessageAt: '2026-07-21T12:00:00.000Z',
        resolvedAt: null,
        ...overrides,
      },
    },
  } as EventData
}

function messageCreated(
  senderType: 'visitor' | 'agent',
  content = '<p>Hello, I need help &amp; <b>advice</b> @everyone</p>'
): EventData {
  return {
    ...envelope,
    type: 'message.created',
    data: {
      message: {
        id: 'msg_1',
        conversationId: 'conv_123',
        senderType,
        authorPrincipalId: 'principal_2',
        authorName: 'Vera',
        authorEmail: 'vera@example.com',
        content,
        createdAt: '2026-07-21T12:00:00.000Z',
      },
      conversation: conversationRef,
      isFirstMessage: false,
    },
  } as EventData
}

describe('buildDiscordMessage: conversation.created', () => {
  it('links the subject to the inbox and names the visitor and channel', () => {
    const embed = buildDiscordMessage(conversationCreated(), links)?.embeds?.[0]
    expect(embed?.title).toBe('Cannot log in on my tablet')
    expect(embed?.url).toBe(`${ROOT_URL}/admin/inbox?c=conv_123`)
    expect(embed?.author?.name).toContain('vera@example.com')
    expect(embed?.footer?.text).toContain('messenger')
  })

  it('quotes the opening message as plain text', () => {
    const msg = buildDiscordMessage(
      conversationCreated({ openingMessage: '<p>My login fails @everyone</p>' }),
      links
    )
    expect(msg?.content).toBeUndefined()
    expect(msg?.embeds?.[0]?.description).toBe('My login fails @everyone')
  })

  it('keeps the author line within the 256 character embed limit', () => {
    const visitorEmail = `${'a'.repeat(300)}@example.com`
    const embed = buildDiscordMessage(conversationCreated({ visitorEmail }), links)?.embeds?.[0]
    expect(embed?.author?.name.length).toBeLessThanOrEqual(256)
  })

  it('falls back for anonymous visitors and missing subjects', () => {
    const embed = buildDiscordMessage(
      conversationCreated({ subject: '  ', visitorEmail: null }),
      links
    )?.embeds?.[0]
    expect(embed?.title).toBe('New conversation')
    expect(embed?.author?.name).toContain('Anonymous visitor')
  })
})

describe('buildDiscordMessage: message.created', () => {
  it('quotes a customer message as plain text inside an embed linked to the inbox', () => {
    const msg = buildDiscordMessage(messageCreated('visitor'), links)
    // Customer text stays inside the embed, where mentions never ping.
    expect(msg?.content).toBeUndefined()
    const embed = msg?.embeds?.[0]
    expect(embed?.url).toBe(`${ROOT_URL}/admin/inbox?c=conv_123`)
    expect(embed?.author?.name).toContain('Vera')
    expect(embed?.description).toContain('Hello, I need help')
    expect(embed?.description).not.toContain('<b>')
  })

  it('returns null for teammate replies so they never post', () => {
    expect(buildDiscordMessage(messageCreated('agent'), links)).toBeNull()
  })
})

describe('changelog.published', () => {
  function published(contentPreview: string, contentHtml: string): EventData {
    return {
      ...envelope,
      type: 'changelog.published',
      data: {
        changelog: {
          id: 'changelog_1',
          title: 'Update 2026-12-15 — Faster answers',
          contentPreview,
          contentHtml,
          publishedAt: '2026-12-15T10:00:00.000Z',
          linkedPostCount: 0,
        },
      },
    } as EventData
  }

  it('links the entry, leads with the first paragraph and lists the sections', () => {
    const msg = buildDiscordMessage(
      published(
        'Answers arrive sooner.\n\n### Companion v0.7.4\n\n- New: a thing',
        '<p>Answers arrive sooner.</p><h3>Companion v0.7.4</h3><ul><li>x</li></ul><h3>Self-host <em>v0.4.8</em></h3>'
      ),
      links
    )
    const embed = msg?.embeds?.[0]
    expect(embed?.url).toBe(`${ROOT_URL}/changelog/changelog_1`)
    expect(embed?.title).toBe('Update 2026-12-15 — Faster answers')
    expect(embed?.description).toBe('Answers arrive sooner.')
    expect(embed?.fields).toEqual([
      { name: 'In this update', value: 'Companion v0.7.4 · Self-host v0.4.8' },
    ])
    expect(embed?.author).toBeUndefined()
    expect(msg?.content).toBeUndefined()
  })

  it('omits the sections field when the entry has no headings', () => {
    const msg = buildDiscordMessage(published('Just a fix.', '<p>Just a fix.</p>'), links)
    expect(msg?.embeds?.[0]?.fields).toBeUndefined()
    expect(msg?.embeds?.[0]?.description).toBe('Just a fix.')
  })
})
