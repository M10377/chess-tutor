import { useState } from 'react'
import { chatgptUrl, claudeUrl, MAX_URL_PROMPT } from '../lib/tutor'

const CHATS = [
  { name: 'Claude', url: claudeUrl },
  { name: 'ChatGPT', url: chatgptUrl },
] as const

/**
 * Two buttons, 'Ask Claude' and 'Ask ChatGPT', that open the chat with a ready-made question (and copy it to the
 * clipboard as a fallback). Each uses the person's own plan, so it costs nothing extra.
 */
interface Props {
  /** Added to each label, e.g. 'about this move'. */
  context?: string
  prompt: () => string
}

export function AskClaude({ context, prompt }: Props) {
  const [note, setNote] = useState('')

  const ask = async (chat: (typeof CHATS)[number]) => {
    // Built synchronously, and nothing but the clipboard write is awaited before window.open: a popup blocker only
    // lets a window open close to the click.
    const text = prompt()
    let copied = false
    try {
      await navigator.clipboard.writeText(text)
      copied = true
    } catch {
      /* clipboard blocked: the link still carries the question when it fits */
    }
    window.open(chat.url(text), '_blank', 'noopener')
    setNote(
      text.length > MAX_URL_PROMPT
        ? copied
          ? `Question copied. Paste it into the new ${chat.name} chat.`
          : "Couldn't copy the question. Your browser blocked the clipboard."
        : copied
          ? `Opened ${chat.name} with your question (also copied, in case it is not filled in).`
          : `Opened ${chat.name} with your question.`,
    )
    window.setTimeout(() => setNote(''), 6000)
  }

  return (
    <span className="ask-claude">
      {CHATS.map((chat) => (
        <button key={chat.name} onClick={() => ask(chat)}>
          Ask {chat.name}
          {context ? ` ${context}` : ''}
        </button>
      ))}
      {note && <span className="muted small"> {note}</span>}
    </span>
  )
}
