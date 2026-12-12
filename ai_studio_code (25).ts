import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  ChatLanguageMode,
  ChatMessage,
  ChatModelChoice,
} from '../../shared/types.ts';
import { sendChatMessage } from '../services/agentApi.ts';
import { MarkdownRenderer } from './MarkdownRenderer.tsx';

export interface ChatThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

interface ChatViewProps {
  threads: ChatThread[];
  activeThread: ChatThread | null;
  onSelectThread: (threadId: string) => void;
  onCreateNewChat: () => void;
  onDeleteThread: (threadId: string) => void;
  onUpdateThread: (thread: ChatThread) => void;
}

const LANGUAGE_MODES: Array<{ id: ChatLanguageMode; label: string }> = [
  { id: 'auto', label: 'Auto (EN / اردو / हिन्दी)' },
  { id: 'en', label: 'English' },
  { id: 'ur', label: 'اردو' },
  { id: 'hi', label: 'हिन्दी' },
  { id: 'trilingual', label: 'All 3 Languages' },
];

const QUICK_PROMPTS: Array<{
  languageLabel: string;
  mode: ChatLanguageMode;
  prompt: string;
}> = [
  {
    languageLabel: 'English',
    mode: 'en',
    prompt: 'Explain how REST APIs work for mobile apps in simple terms.',
  },
  {
    languageLabel: 'اردو (Urdu)',
    mode: 'ur',
    prompt: 'مصنوعی ذہانت روزمرہ زندگی کو کیسے بہتر بنا رہی ہے؟ آسان الفاظ میں بتائیں۔',
  },
  {
    languageLabel: 'हिन्दी (Hindi)',
    mode: 'hi',
    prompt: 'क्लाउड कंप्यूटिंग क्या है और यह मोबाइल ऐप्स के लिए क्यों उपयोगी है?',
  },
  {
    languageLabel: 'Urdu + Hindi + English',
    mode: 'trilingual',
    prompt: 'What are 3 daily habits for better focus and productivity?',
  },
];

export function ChatView({
  threads,
  activeThread,
  onSelectThread,
  onCreateNewChat,
  onDeleteThread,
  onUpdateThread,
}: ChatViewProps) {
  const [input, setInput] = useState<string>('');
  const [languageMode, setLanguageMode] = useState<ChatLanguageMode>('auto');
  const [model, setModel] = useState<ChatModelChoice>('gemini-3.5-flash-lite');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const messages = activeThread?.messages ?? [];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isLoading]);

  const dispatchMessage = async (
    textToSend: string,
    overrideMode?: ChatLanguageMode,
    skipAddingUserMsg = false
  ) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isLoading) return;

    const chosenMode = overrideMode ?? languageMode;
    setErrorMessage(null);
    setLastFailedPrompt(null);

    const threadId = activeThread?.id ?? `chat_${Date.now()}`;
    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
      languageMode: chosenMode,
    };

    const existingMessages = activeThread?.messages ?? [];
    const nextMessages = skipAddingUserMsg
      ? existingMessages
      : [...existingMessages, userMessage];

    const updatedThread: ChatThread = {
      id: threadId,
      title:
        activeThread && activeThread.messages.length > 0
          ? activeThread.title
          : trimmed.slice(0, 64),
      updatedAt: new Date().toISOString(),
      messages: nextMessages,
    };

    onUpdateThread(updatedThread);
    if (!skipAddingUserMsg) {
      setInput('');
    }
    setIsLoading(true);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const historyForApi = (skipAddingUserMsg ? existingMessages.slice(0, -1) : existingMessages).map(
        (m) => ({
          role: m.role,
          content: m.content,
        })
      );

      const response = await sendChatMessage(
        {
          message: trimmed,
          history: historyForApi,
          languageMode: chosenMode,
          model,
        },
        controller.signal
      );

      const assistantMessage: ChatMessage = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        content: response.reply,
        timestamp: new Date().toISOString(),
        model: response.model,
        languageMode: response.languageMode,
        tokenUsage: response.tokenUsage,
      };

      onUpdateThread({
        ...updatedThread,
        updatedAt: new Date().toISOString(),
        messages: [...nextMessages, assistantMessage],
      });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const message =
          err instanceof Error ? err.message : 'Unable to generate a response right now.';
        setErrorMessage(message);
        setLastFailedPrompt(trimmed);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void dispatchMessage(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !isLoading) {
        void dispatchMessage(input);
      }
    }
  };

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-[272px_minmax(0,1fr)] gap-6 items-start">
      {/* Left Sidebar: Chat Conversations */}
      <aside className="bg-white border border-slate-200 rounded-xl p-4 lg:sticky lg:top-22">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Conversations
          </h2>
          <button
            type="button"
            onClick={onCreateNewChat}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
          >
            New Chat
          </button>
        </div>

        {threads.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-xs text-slate-500 leading-relaxed">
              Your Gemini conversations in Urdu, Hindi, and English will appear here.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 mt-1 max-h-[520px] overflow-y-auto">
            {threads.map((thread) => {
              const isSelected = activeThread?.id === thread.id;
              return (
                <li key={thread.id} className="py-2.5 first:pt-2 last:pb-1">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMessage(null);
                        onSelectThread(thread.id);
                      }}
                      className={`text-left flex-1 min-w-0 cursor-pointer rounded p-1 -m-1 transition-colors ${
                        isSelected ? 'text-blue-700' : 'text-slate-800 hover:text-slate-950'
                      }`}
                    >
                      <p dir="auto" className="text-xs font-medium line-clamp-2 leading-snug">
                        {thread.title}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                        <span>{thread.messages.length} msgs</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete conversation"
                      onClick={() => onDeleteThread(thread.id)}
                      className="p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      {/* Main Chat Console */}
      <main className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-[680px] max-h-[calc(100vh-112px)] overflow-hidden">
        {/* Controls Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-white">
          <div>
            <h1 className="font-display text-base font-semibold text-slate-900">
              Gemini Multilingual Chatbot
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Official Google Gen AI SDK · Answers in Urdu (اردو), Hindi (हिन्दी), and English
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {LANGUAGE_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setLanguageMode(mode.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    languageMode === mode.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600">
              <span className="font-medium text-slate-700">Model</span>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value as ChatModelChoice)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
              >
                <option value="gemini-4-hydrogen">Gemini Flash (gemini-4-hydrogen)</option>
                <option value="gemini-3.5-flash-lite">Gemini Flash Lite (gemini-3.5-flash-lite)</option>
              </select>
            </label>
          </div>
        </div>

        {/* Message Feed */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-5">
          {messages.length === 0 && !isLoading ? (
            <div className="max-w-2xl mx-auto py-8 space-y-6">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                  <MessageSquare className="w-4 h-4 text-blue-700" />
                  <span>Ask anything in English, Urdu (اردو), or Hindi (हिन्दी)</span>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Type a question below or try one of these prompts. Switch between Auto language
                  detection or All 3 Languages to receive answers simultaneously in English, Urdu,
                  and Hindi.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {QUICK_PROMPTS.map((item) => (
                  <button
                    key={item.languageLabel}
                    type="button"
                    onClick={() => {
                      setLanguageMode(item.mode);
                      void dispatchMessage(item.prompt, item.mode);
                    }}
                    className="text-left p-4 rounded-lg border border-slate-200 hover:border-blue-700/50 hover:bg-slate-50/70 transition-colors cursor-pointer group"
                  >
                    <div className="text-xs text-slate-500 mb-1">{item.languageLabel}</div>
                    <p
                      dir="auto"
                      className="text-sm font-medium text-slate-900 group-hover:text-blue-700 leading-relaxed"
                    >
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[80%] bg-blue-700 text-white rounded-xl px-4 py-3 text-[15px] leading-relaxed">
                    <div dir="auto" className="whitespace-pre-wrap break-words">
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  <div className="max-w-[88%] bg-slate-50 border border-slate-200 rounded-xl px-5 py-4 space-y-3">
                    <div dir="auto">
                      <MarkdownRenderer content={msg.content} />
                    </div>
                    <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                      <div className="flex items-center gap-2 font-mono tabular-nums">
                        <span>{msg.model ?? 'gemini-4-hydrogen'}</span>
                        {msg.tokenUsage && msg.tokenUsage.totalTokens > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{msg.tokenUsage.totalTokens.toLocaleString()} tokens</span>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}

          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-3.5 flex items-center gap-3 text-sm text-slate-700">
                <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
                <span>Generating answer with Gemini Flash...</span>
              </div>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-wrap items-start justify-between gap-3 text-sm text-red-900"
            >
              <div className="flex items-start gap-2.5 flex-1 min-w-[200px]">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium">Unable to generate answer</div>
                  <p className="mt-0.5 text-xs text-red-800">{errorMessage}</p>
                </div>
              </div>
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => void dispatchMessage(lastFailedPrompt, undefined, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-900 bg-white border border-red-200 hover:bg-red-100 rounded-lg cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Message Input & Send Bar */}
        <form
          onSubmit={handleSubmit}
          className="px-6 py-4 border-t border-slate-200 bg-white"
        >
          <div className="flex items-end gap-3">
            <textarea
              rows={2}
              dir="auto"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Write a message in English, اردو, or हिन्दी... (Press Enter to send)"
              aria-label="Chat message input"
              className="flex-1 px-3.5 py-2.5 text-[15px] text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 resize-none"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sending...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </>
              )}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}