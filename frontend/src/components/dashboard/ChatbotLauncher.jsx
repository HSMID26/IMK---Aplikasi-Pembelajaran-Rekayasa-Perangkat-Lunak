import { useState } from 'react';
import mascot from '../../assets/login-mascot.png';
import ChatbotPreview from '../ChatbotPreview';
import './ChatbotLauncher.css';

export default function ChatbotLauncher({ isDbConnected }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      {isOpen && (
        <aside className="dashboard-chatbot-panel" aria-label="Chatbot RPLearn">
          <button
            className="dashboard-chatbot-close"
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Tutup chatbot"
          >
            ×
          </button>
          <ChatbotPreview isDbConnected={isDbConnected} />
        </aside>
      )}
      <button
        className="dashboard-chatbot-launcher"
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((current) => !current)}
      >
        <span className="dashboard-chatbot-bubble" aria-hidden="true">▢</span>
        <span>Tanya<br />Rani</span>
        <img src={mascot} alt="" />
      </button>
    </>
  );
}
