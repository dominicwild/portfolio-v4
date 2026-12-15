"use client"
import {AnimatePresence, motion} from "motion/react";
import React, {
    createContext,
    useContext,
    useState,
    ReactNode,
    useEffect,
    useMemo,
    ReactElement,
} from "react";
import {createPortal} from "react-dom";

type OverlayContextType = {
    show: (content: ReactNode) => void;
    hide: () => void;
    addOnHideCallback: (func: () => void) => void;
};

const OverlayContext = createContext<OverlayContextType | null>(null);

export const useOverlay = () => {
    const ctx = useContext(OverlayContext);
    if (!ctx) throw new Error("useOverlay must be used within OverlayProvider");
    return ctx;
};

export const OverlayProvider = ({children}: { children: ReactNode }) => {
    const [content, setContent] = useState<ReactNode | null>(null);
    const [mounted, setMounted] = useState(false);
    const [onHideCallbacks, setOnHideCallbacks] = useState<(() => void)[]>([])

    const show = (node: ReactNode) => setContent(node)

    const values = useMemo(() => {
        return {
            show,
            hide: () => {
                setContent(null)
                for (const onHideCallback of onHideCallbacks) {
                    onHideCallback();
                }
            },
            addOnHideCallback: (func: () => void) => {
                setOnHideCallbacks((prevOnHideCallbacks) => [
                    ...prevOnHideCallbacks, func
                ])
            }
        }
    }, [onHideCallbacks, setOnHideCallbacks])

    useEffect(() => {
        if (!content) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                values.hide();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [content, values]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- document.body only exists after mount
        setMounted(true);
    }, []);

    let toRender: ReactElement | null = null;
    if (content) {
        toRender = (
            <motion.div
                className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center transition-all  ease-in-out duration-500"
                initial={{opacity: 0}}
                animate={{opacity: 1}}
                exit={{opacity: 0}}
                transition={{duration: 0.3}}
            >
                <div onClick={values.hide} className="absolute inset-0"/>
                <div className="relative z-10">{content}</div>
            </motion.div>
        )
    }

    const portal = useMemo(() => {
        if (!mounted) return null;
        return createPortal(
            <AnimatePresence>
                {toRender}
            </AnimatePresence>,
            document.body
        );
    }, [mounted, content]);

    return (
        <OverlayContext.Provider value={values}>
            {children}
            {portal}
        </OverlayContext.Provider>
    );
};
