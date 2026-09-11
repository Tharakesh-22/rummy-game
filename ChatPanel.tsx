import React, { useState, useEffect, useRef } from 'react';
import { ChatMessage } from '../game/types';
import { Send, X, MessageSquare } from 'lucide-react';

interface ChatPanelProps {
  messages: ChatMessage[];
  myPlayerId: string;
  onSendMessage: (text: string) => void;
  onClose: () => void;
  isChatDisabled?: boolean;
  chatDisabledReason?: string;
}

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  myPlayerId,
  onSendMessage,
  onClose,
  isChatDisabled = false,
  chatDisabledReason,
}) => {
  const [inputText, setInputText] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (isChatDisabled || !inputText.trim()) return;
    onSendMessage(inputText.trim());
    setInputText('');
  };

  return (
    <div className="fixed right-3 bottom-24 sm:bottom-28 z-40 w-80 sm:w-96 bg-[#0D1411]/98 border border-[#23332A] rounded-2xl shadow-2xl shadow-black/90 ring-1 ring-[#D4AF37]/20 backdrop-blur-md flex flex-col h-80 sm:h-96 text-[#FAFBFB] overflow-hidden">
      {/* Chat Header */}
      <div className="p-3 bg-[#080D0B] border-b border-[#1D2A23] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#D4AF37]" />
          <span className="text-xs font-bold text-[#FAFBFB]">Table Chat &amp; Log</span>
        </div>
        <button
          onClick={onClose}
          className="p-1 text-[#8FA399] hover:text-[#FAFBFB] rounded transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Messages List */}
      <div ref={scrollRef} className="flex-1 p-3 overflow-y-auto space-y-2 text-xs">
        {messages.map((msg) => {
          if (msg.isSystem) {
            return (
              <div
                key={msg.id}
                className="py-1 px-2.5 bg-[#141F1A] border border-[#23332B] rounded-lg text-[11px] text-[#D4AF37] text-center italic"
              >
                {msg.text}
              </div>
            );
          }

          const isMe = msg.senderId === myPlayerId;
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
            >
              <span className="text-[10px] text-[#7A8A82] mb-0.5 font-medium">
                {isMe ? 'You' : msg.senderName}
              </span>
              <div
                className={`px-3 py-1.5 rounded-xl max-w-[85%] break-words ${
                  isMe
                    ? 'bg-[#D4AF37] text-[#0A0F0D] font-medium rounded-tr-none shadow-sm'
                    : 'bg-[#141F1A] text-[#DCE2DF] rounded-tl-none border border-[#23332B]'
                }`}
              >
                {msg.text}
              </div>
            </div>
          );
        })}
      </div>

      {/* Input Bar */}
      {isChatDisabled ? (
        <div className="p-3 bg-[#080D0B] border-t border-[#1D2A23] text-center text-xs text-[#8FA399] italic">
          {chatDisabledReason || 'Chat is disabled for spectators during the active round.'}
        </div>
      ) : (
        <form onSubmit={handleSend} className="p-2.5 bg-[#080D0B] border-t border-[#1D2A23] flex gap-2">
          <input
            type="text"
            value={inputText}
            maxLength={150}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Type message..."
            className="flex-1 px-3 py-1.5 bg-[#050807] border border-[#23332A] rounded-xl text-xs text-[#FAFBFB] placeholder-[#5D6F66] focus:outline-none focus:ring-1 focus:ring-[#D4AF37] font-medium"
          />
          <button
            type="submit"
            className="px-3 py-1.5 bg-[#D4AF37] hover:bg-[#E5C158] text-[#0A0F0D] font-bold rounded-xl transition cursor-pointer flex items-center justify-center shadow-md shadow-[#D4AF37]/20"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      )}
    </div>
  );
};
