import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import api from "../../lib/api";

// Chat history is owned by AppPage so it survives code edits and tab switches.
// `sessionKey` changes whenever AppPage starts a new conversation (new/different
// snippet); replies that arrive for an old session are discarded.
export default function ChatTab({ code, language, messages, setMessages, sessionKey, active = true }) {
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const messagesEndRef = useRef(null);
    const currentSession = useRef(sessionKey);

    useEffect(() => {
        currentSession.current = sessionKey;
    }, [sessionKey]);

    useEffect(() => {
        if (active) messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, [messages, isLoading, active]);

    const handleSend = async (e) => {
        e.preventDefault();
        if (!input.trim() || !code.trim() || isLoading) return;

        const session = sessionKey;
        const userMsg = { role: "user", content: input.trim() };
        const newMessages = [...messages, userMsg];

        setMessages(newMessages);
        setInput("");
        setIsLoading(true);

        try {
            const { data } = await api.post("/api/chat", {
                code,
                language,
                messages: newMessages,
            });

            if (data.message && currentSession.current === session) {
                setMessages((prev) => [...prev, data.message]);
            }
        } catch (err) {
            console.error("Chat error:", err);
            if (currentSession.current === session) {
                const reason = err.response?.data?.error ?? "Failed to get response. Please try again.";
                setMessages((prev) => [...prev, { role: "assistant", content: `**Error:** ${reason}` }]);
            }
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="chat-container">
            <div className="chat-messages">
                {messages.length === 0 && (
                    <div className="chat-empty">
                        Ask a question or request a change for this code snippet.
                    </div>
                )}
                {messages.map((msg, idx) => (
                    <div key={idx} className={`chat-message ${msg.role}`}>
                        <div className="chat-message-content">
                            {msg.role === "assistant" ? (
                                <ReactMarkdown>{msg.content}</ReactMarkdown>
                            ) : (
                                msg.content
                            )}
                        </div>
                    </div>
                ))}
                {isLoading && (
                    <div className="chat-message assistant">
                        <div className="chat-message-content loading">
                            Thinking...
                        </div>
                    </div>
                )}
                <div ref={messagesEndRef} />
            </div>

            <form className="chat-input-area" onSubmit={handleSend}>
                <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask about this code..."
                    disabled={isLoading || !code.trim()}
                    maxLength={4000}
                />
                <button
                    type="submit"
                    disabled={isLoading || !input.trim() || !code.trim()}
                    className="send-btn"
                >
                    Send
                </button>
            </form>
        </div>
    );
}
