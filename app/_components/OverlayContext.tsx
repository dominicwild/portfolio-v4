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

    const dialogRef = React.useRef<HTMLDialogElement>(null);
    useEffect(() => {
        if (content) {
            dialogRef.current?.showModal();
        } else {
            dialogRef.current?.close();
        }
    }, [content]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- document.body only exists after mount
        setMounted(true);
    }, []);

    let toRender: ReactElement | null = null;
    if (content) {
        toRender = (
            <motion.dialog
                ref={dialogRef}
                aria-label="Project image"
                onCancel={event => {
                    event.preventDefault();
                    values.hide();
                }}
                className="fixed inset-0 z-50 w-full h-full max-w-none max-h-none bg-black/50 backdrop:bg-transparent flex items-center justify-center transition-all ease-in-out duration-500"
                initial={{opacity: 0}}
                animate={{opacity: 1}}
                exit={{opacity: 0}}
                transition={{duration: 0.3}}
            >
                <button type="button" aria-label="Close image" onClick={values.hide} className="absolute inset-0 cursor-pointer"/>
                <div className="relative z-10">{content}</div>
            </motion.dialog>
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
