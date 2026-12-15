"use client";

import React, {ReactNode, useEffect, useRef, useState} from "react";
import {CardContent, CardFooter} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {ChevronDown} from "lucide-react";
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
            <CardContent
                ref={contentRef}
                className={"expandable-content flex-grow overflow-hidden transition-all duration-500 ease-in-out relative"}
                style={{maxHeight}}
            >
                {!expanded && needsExpansion && (
                    <div
                        className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-card to-transparent pointer-events-none"></div>
                )}
                <div ref={innerRef}>
                    {children}
                </div>
            </CardContent>
            {needsExpansion && (
                <CardFooter className={"justify-center mt-auto"}>
                    <Button
                        variant="outline"
                        onClick={toggleExpand}
                        className="w-full flex items-center justify-center gap-2 transition-all duration-300 cursor-pointer group"
                    >
                        <span>{expanded ? "Show Less" : "Read More"}</span>
                        <div className={`chevron-float chevron-rotate ${expanded ? "rotated" : ""}`}
                             style={{display: "inline-block"}}>
                            <ChevronDown className="h-4 w-4"/>
                        </div>
                    </Button>
                </CardFooter>
            )}
        </>
    );
};

export default ExpandableContent;
