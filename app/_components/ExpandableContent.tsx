"use client";

import React, {ReactNode, useEffect, useRef, useState} from "react";
import {CardContent, CardFooter} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {ChevronDown} from "lucide-react";
import "./ExpandableContent.css";

interface ExpandableContentProps {
    children: ReactNode;
}

const ExpandableContent = ({children}: ExpandableContentProps) => {
    const [expanded, setExpanded] = useState(false);
    const [contentHeight, setContentHeight] = useState(0);
    const contentRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const measure = () => {
            if (contentRef.current) {
                setContentHeight(contentRef.current.scrollHeight);
            }
        };
        measure();
        window.addEventListener("resize", measure);
        return () => window.removeEventListener("resize", measure);
    }, []);

    const collapsedHeight = 200;
    const needsExpansion = contentHeight > collapsedHeight;

    const toggleExpand = () => {
        setExpanded(!expanded);
    };

    return (
        <>
            <CardContent
                ref={contentRef}
                className={"flex-grow overflow-hidden transition-all duration-500 ease-in-out relative"}
                style={{
                    maxHeight: expanded ? `${contentHeight}px` : `${collapsedHeight}px`,
                }}
            >
                {!expanded && needsExpansion && (
                    <div
                        className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-card to-transparent pointer-events-none"></div>
                )}
                {children}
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
