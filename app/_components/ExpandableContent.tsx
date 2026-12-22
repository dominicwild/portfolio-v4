"use client";

import React, {ReactNode, useEffect, useRef, useState} from "react";
import "./ExpandableContent.css";

interface ExpandableContentProps {
    children: ReactNode;
}

const COLLAPSED_HEIGHT = 200;

const ExpandableContent = ({children}: ExpandableContentProps) => {
    const [expanded, setExpanded] = useState(false);
    const [contentHeight, setContentHeight] = useState(0);
    const contentRef = useRef<HTMLDivElement>(null);
    const innerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const content = contentRef.current;
        const inner = innerRef.current;
        if (!content || !inner) return;

        let cancelled = false;
        const measure = () => {
            if (cancelled) return;
            setContentHeight(content.scrollHeight);
        };

        measure();

        const observer = new ResizeObserver(measure);
        observer.observe(inner);

        void document.fonts.ready.then(measure);

        return () => {
            cancelled = true;
            observer.disconnect();
        };
    }, [children]);

    const needsExpansion = contentHeight > COLLAPSED_HEIGHT;

    const toggleExpand = () => {
        setExpanded((prev) => !prev);
    };

    let maxHeight: string | undefined;
    if (needsExpansion) {
        maxHeight = expanded ? `${contentHeight}px` : `${COLLAPSED_HEIGHT}px`;
    }

    return (
        <>
            <div
                data-slot="card-content"
                ref={contentRef}
                className={"px-6 expandable-content flex-grow overflow-hidden transition-[max-height] duration-500 ease-in-out relative"}
                style={{maxHeight}}
            >
                {!expanded && needsExpansion && (
                    <div
                        className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-card to-transparent pointer-events-none"></div>
                )}
                <div ref={innerRef}>
                    {children}
                </div>
            </div>
            {needsExpansion && (
                <div data-slot="card-footer" className={"flex items-center px-6 [.border-t]:pt-6 justify-center mt-auto"}>
                    <button
                        type="button"
                        data-slot="button"
                        onClick={toggleExpand}
                        className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50 h-9 px-4 py-2 has-[>svg]:px-3 w-full cursor-pointer group"
                    >
                        <span>{expanded ? "Show Less" : "Read More"}</span>
                        <div className={`chevron-float chevron-rotate ${expanded ? "rotated" : ""}`}
                             style={{display: "inline-block"}}>
                            <svg
                                aria-hidden="true"
                                xmlns="http://www.w3.org/2000/svg"
                                width="24"
                                height="24"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="h-4 w-4"
                            >
                                <path d="m6 9 6 6 6-6"/>
                            </svg>
                        </div>
                    </button>
                </div>
            )}
        </>
    );
};

export default ExpandableContent;
