'use client';

/**
 * ChatWidget - Client component for chat UI interactions.
 *
 * Renders the message list and input form, connecting to
 * ChatProvider for state management.
 */

import { useRef, useEffect, type FormEvent, useState } from 'react';

import { useFormChat } from './chat-provider';
import { ChatMessage } from './chat-message';

export function ChatWidget() {
  const { messages, sendMessage, status, error } = useFormChat();
  const isLoading = status === 'submitted' || status === 'streaming';
  console.log(status, "status");
  // const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Handle form submission
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const inputEl = inputRef.current;
    if (!inputEl) return;
    const input = inputEl.value;
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;

    void sendMessage(trimmed);
    inputEl.value = '';
  };

  return (
    <>
      {/* Messages container */}
      <div
        className="flex-1 overflow-y-auto px-4 py-3"
        role="log"
        aria-live="polite"
        aria-label="Chat messages"
      >
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Ask me anything about this form
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message) => (
              <ChatMessage key={message.id} message={message} />
            ))}

            {/* Typing indicator */}
            {isLoading && (
              <div
                className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400"
                aria-label="AI is typing"
              >
                <span className="flex gap-1">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.3s]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.15s]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-zinc-400" />
                </span>
              </div>
            )}

            {/* Error display */}
            {error && (
              <div
                role="alert"
                className="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/20 dark:text-red-400"
              >
                {error.message || 'An error occurred'}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Input form */}
      <form
        onSubmit={handleSubmit}
        className="flex-shrink-0 border-t border-zinc-200 p-4 dark:border-zinc-800"
      >
        <div className="flex gap-2">
          <input
            ref={inputRef}
            type="text"
            // value={input}
            // onChange={(e) => setInput(e.target.value)}
            placeholder="Type a message..."
            disabled={isLoading}
            className="flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            aria-label="Chat message input"
          />
          <button
            type="submit"
            disabled={isLoading}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            aria-label="Send message"
          >
            Send
          </button>
        </div>
      </form>
    </>
  );
}
