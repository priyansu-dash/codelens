import { useState, useEffect, useRef } from "react";
import Sidebar from "../components/layout/Sidebar";
import TopBar from "../components/layout/TopBar";
import CodeEditor from "../components/editor/CodeEditor";
import OutputTabs from "../components/output/OutputTabs";
import { DEFAULT_CODE } from "../lib/mockData";
import api from "../lib/api";

export default function AppPage({ onLogout }) {
    const [history, setHistory] = useState([]);
    const [activeId, setActiveId] = useState(null);
    const [language, setLanguage] = useState("python");
    const [code, setCode] = useState(DEFAULT_CODE);
    const [analysis, setAnalysis] = useState(null);
    const [analyzing, setAnalyzing] = useState(false);
    const [error, setError] = useState("");
    // Chat lives here (not in ChatTab) so edits/tab switches don't wipe it.
    // It's reset only when switching to a different snippet, New, or deleting the active one.
    const [chatMessages, setChatMessages] = useState([]);
    const [chatSessionKey, setChatSessionKey] = useState(0);
    const selectReqRef = useRef(0);

    const resetChat = () => {
        setChatMessages([]);
        setChatSessionKey((k) => k + 1);
    };

    useEffect(() => {
        api.get("/api/snippets")
            .then(({ data }) => setHistory(data.snippets))
            .catch(() => { });
    }, []);

    const handleSelect = async (item) => {
        const reqId = ++selectReqRef.current;
        if (item.id !== activeId) resetChat();
        setActiveId(item.id);
        setLanguage(item.language);
        setAnalysis(null);
        setError("");

        try {
            const { data } = await api.get(`/api/snippets/${item.id}`);
            if (selectReqRef.current !== reqId) return;
            setCode(data.code);
            setLanguage(data.language);
            setAnalysis(data.analysis);
        } catch {
            if (selectReqRef.current !== reqId) return;
            setError("Failed to load snippet.");
        }
    };

    const handleNew = () => {
        resetChat();
        setActiveId(null);
        setCode("");
        setAnalysis(null);
        setError("");
    };

    const handleDelete = async (id) => {
        try {
            await api.post(`/api/snippets/${id}/delete`);
            setHistory((prev) => prev.filter((h) => h.id !== id));
            if (activeId === id) {
                resetChat();
                setActiveId(null);
                setCode("");
                setAnalysis(null);
                setError("");
            }
        } catch {
            setError("Failed to delete snippet.");
        }
    };

    const handleRename = async (id, newLabel) => {
        setError("");
        try {
            const { data } = await api.post(`/api/snippets/${id}/rename`, { label: newLabel });
            setHistory((prev) =>
                prev.map((h) => (h.id === id ? { ...h, label: data.label } : h))
            );
        } catch (err) {
            console.error('Rename failed:', err.response?.data || err.message);
            setError("Failed to rename snippet.");
        }
    };

    const handleAnalyze = async () => {
        if (!code.trim()) return;
        setAnalyzing(true);
        setError("");
        setAnalysis(null);

        try {
            const payload = activeId != null
                ? { code, language, snippetId: activeId }
                : { code, language };
            const { data } = await api.post("/api/analyze", payload);

            if (data.snippetId != null) {
                setHistory((prev) => {
                    const existing = prev.find((h) => h.id === data.snippetId);
                    const newItem = {
                        id: data.snippetId,
                        language: data.language,
                        first_line: data.firstLine,
                        label: data.label ?? existing?.label ?? null,
                        created_at: data.createdAt,
                    };
                    if (existing) {
                        return prev.map((h) => (h.id === newItem.id ? newItem : h));
                    }
                    return [newItem, ...prev].slice(0, 10);
                });
                setActiveId(data.snippetId);
            }
            setAnalysis(data.analysis);
        } catch (err) {
            setError(err.response?.data?.error ?? "Analysis failed. Please try again.");
        } finally {
            setAnalyzing(false);
        }
    };

    const active = activeId ? history.find((h) => h.id === activeId) : null;
    const snippetName = active
        ? (active.label || active.first_line || "").slice(0, 40)
        : null;

    return (
        <div className="app-root">
            <Sidebar
                history={history}
                activeId={activeId}
                onSelect={handleSelect}
                onNew={handleNew}
                onDelete={handleDelete}
                onRename={handleRename}
            />

            <div className="main-area">
                <TopBar
                    language={language}
                    onLanguageChange={setLanguage}
                    snippetName={snippetName}
                    onLogout={onLogout}
                    onAnalyze={handleAnalyze}
                    analyzing={analyzing}
                />

                <div className="work-area">
                    <div className="editor-pane">
                        <CodeEditor value={code} onChange={setCode} language={language} />
                    </div>

                    <div className="output-pane">
                        {error && <div className="analyze-error">{error}</div>}
                        <OutputTabs
                            analysis={analysis}
                            loading={analyzing}
                            code={code}
                            language={language}
                            chatMessages={chatMessages}
                            setChatMessages={setChatMessages}
                            chatSessionKey={chatSessionKey}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}