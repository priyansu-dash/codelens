import { useState } from "react";
import ExplanationTab from "./ExplanationTab";
import ComplexityTab from "./ComplexityTab";
import RefactorTab from "./RefactorTab";
import ChatTab from "./ChatTab";

const TABS = [
    { id: "explanation", label: "Explanation" },
    { id: "complexity", label: "Complexity" },
    { id: "refactor", label: "Refactor" },
    { id: "chat", label: "Chat" },
];

export default function OutputTabs({ analysis, loading, code, language, chatMessages, setChatMessages, chatSessionKey }) {
    const [activeTab, setActiveTab] = useState("explanation");

    return (
        <div className="output-panel">
            <div className="tab-bar">
                {TABS.map((tab) => (
                    <button
                        key={tab.id}
                        className={`tab-btn ${activeTab === tab.id ? "active" : ""}`}
                        onClick={() => setActiveTab(tab.id)}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            <div className="tab-body">
                {activeTab === "explanation" && (
                    <ExplanationTab data={analysis?.explanation} loading={loading} />
                )}
                {activeTab === "complexity" && (
                    <ComplexityTab data={analysis?.complexity} loading={loading} />
                )}
                {activeTab === "refactor" && (
                    <RefactorTab data={analysis?.refactor} loading={loading} />
                )}
                {/* Chat stays mounted (just hidden) so draft input and in-flight requests survive tab switches */}
                <div className="chat-pane" style={{ display: activeTab === "chat" ? "block" : "none" }}>
                    <ChatTab
                        code={code}
                        language={language}
                        messages={chatMessages}
                        setMessages={setChatMessages}
                        sessionKey={chatSessionKey}
                        active={activeTab === "chat"}
                    />
                </div>
            </div>
        </div>
    );
}