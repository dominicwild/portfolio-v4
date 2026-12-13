"use client";

import React, {
    createContext,
    ReactNode,
    useCallback,
    useContext,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {createPortal} from "react-dom";

export type OverlayRequest = {
    content: ReactNode;
    getOriginRect: () => DOMRect | null;
    onClose: () => void;
};

type OverlayContextType = {
    show: (request: OverlayRequest) => void;
    hide: () => void;
};

const OverlayContext = createContext<OverlayContextType | null>(null);

export const useOverlay = () => {
    const ctx = useContext(OverlayContext);
    if (!ctx) throw new Error("useOverlay must be used within OverlayProvider");
    return ctx;
};

function flipTransform(from: DOMRect, to: DOMRect): string {
    const dx = (from.left + from.width / 2) - (to.left + to.width / 2);
    const dy = (from.top + from.height / 2) - (to.top + to.height / 2);
    const sx = from.width / to.width;
    const sy = from.height / to.height;
    return `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
}

export const OverlayProvider = ({children}: { children: ReactNode }) => {
    const [active, setActive] = useState<OverlayRequest | null>(null);
    const [mounted, setMounted] = useState(false);

    const activeRef = useRef<OverlayRequest | null>(null);
    const closingRef = useRef(false);
    const backdropRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        activeRef.current = active;
    }, [active]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- document.body only exists after mount
        setMounted(true);
    }, []);

    const finishClose = useCallback((request: OverlayRequest) => {
        if (activeRef.current !== request) return;
        closingRef.current = false;
        setActive(null);
        request.onClose();
    }, []);

    const hide = useCallback(() => {
        const current = activeRef.current;
        if (!current || closingRef.current) return;
        closingRef.current = true;

        const backdrop = backdropRef.current;
        const content = contentRef.current;
        const animations: Animation[] = [];

        if (backdrop && typeof backdrop.animate === "function") {
            animations.push(
                backdrop.animate([{opacity: 1}, {opacity: 0}], {
                    duration: 250,
                    easing: "ease-in",
                    fill: "forwards",
                })
            );
        }

        if (content && typeof content.animate === "function") {
            const originRect = current.getOriginRect();
            const currentRect = content.getBoundingClientRect();
            if (originRect && currentRect.width > 0 && currentRect.height > 0) {
                animations.push(
                    content.animate(
                        [{transform: "none"}, {transform: flipTransform(originRect, currentRect)}],
                        {
                            duration: 250,
                            easing: "cubic-bezier(0.4, 0, 0.2, 1)",
                            fill: "forwards",
                        }
                    )
                );
            } else {
                animations.push(
                    content.animate(
                        [{opacity: 1, transform: "none"}, {opacity: 0, transform: "scale(0.92)"}],
                        {duration: 200, easing: "ease-in", fill: "forwards"}
                    )
                );
            }
        }

        if (animations.length === 0) {
            finishClose(current);
            return;
        }

        let settled = false;
        const done = () => {
            if (settled) return;
            settled = true;
            finishClose(current);
        };
        const fallbackTimer = window.setTimeout(done, 320);
        Promise.all(animations.map((a) => a.finished.catch(() => undefined))).then(() => {
            window.clearTimeout(fallbackTimer);
            done();
        });
    }, [finishClose]);

    const show = useCallback((request: OverlayRequest) => {
        if (activeRef.current && activeRef.current !== request) {
            activeRef.current.onClose();
        }
        closingRef.current = false;
        setActive(request);
    }, []);

    useLayoutEffect(() => {
        if (!active) return;

        const backdrop = backdropRef.current;
        const content = contentRef.current;

        if (backdrop && typeof backdrop.animate === "function") {
            backdrop.animate([{opacity: 0}, {opacity: 1}], {
                duration: 300,
                easing: "ease-out",
            });
        }

        if (content && typeof content.animate === "function") {
            const originRect = active.getOriginRect();
            const targetRect = content.getBoundingClientRect();
            if (originRect && targetRect.width > 0 && targetRect.height > 0) {
                content.animate(
                    [{transform: flipTransform(originRect, targetRect)}, {transform: "none"}],
                    {duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)"}
                );
            } else {
                content.animate(
                    [{opacity: 0, transform: "scale(0.92)"}, {opacity: 1, transform: "none"}],
                    {duration: 250, easing: "ease-out"}
                );
            }
        }
    }, [active]);

    useEffect(() => {
        if (!active) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                hide();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [active, hide]);

    const contextValue = useMemo(() => ({show, hide}), [show, hide]);

    const portal = mounted && active
        ? createPortal(
            <div className="fixed inset-0 z-50 flex items-center justify-center">
                <div
                    ref={backdropRef}
                    onClick={hide}
                    className="absolute inset-0 bg-black/50 cursor-pointer"
                />
                <div ref={contentRef} className="relative z-10">
                    {active.content}
                </div>
            </div>,
            document.body
        )
        : null;

    return (
        <OverlayContext.Provider value={contextValue}>
            {children}
            {portal}
        </OverlayContext.Provider>
    );
};
