"use client"
import React, {
    createContext,
    useContext,
    useState,
    ReactNode,
    useEffect,
    useMemo,
    useRef,
    useCallback,
} from "react";
import {createPortal} from "react-dom";

type OverlayContextType = {
    show: (content: ReactNode, onHide?: () => void) => void;
    hide: () => void;
};

const OverlayContext = createContext<OverlayContextType | null>(null);

export const useOverlay = () => {
    const ctx = useContext(OverlayContext);
    if (!ctx) throw new Error("useOverlay must be used within OverlayProvider");
    return ctx;
};

export const OverlayProvider = ({children}: { children: ReactNode }) => {
    const [content, setContent] = useState<ReactNode | null>(null);
    const onHideRef = useRef<(() => void) | null>(null);

    const hide = useCallback(() => {
        setContent(null);
        const callback = onHideRef.current;
        onHideRef.current = null;
        callback?.();
    }, []);

    const show = useCallback((node: ReactNode, onHide?: () => void) => {
        onHideRef.current?.();
        onHideRef.current = onHide ?? null;
        setContent(node);
    }, []);

    const values = useMemo(() => ({show, hide}), [show, hide]);

    useEffect(() => {
        if (!content) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                hide();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [content, hide]);

    const portal = content !== null
        ? createPortal(
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center overlay-fade-in">
                <div onClick={hide} className="absolute inset-0"/>
                <div className="relative z-10">{content}</div>
            </div>,
            document.body
        )
        : null;

    return (
        <OverlayContext.Provider value={values}>
            {children}
            {portal}
        </OverlayContext.Provider>
    );
};
