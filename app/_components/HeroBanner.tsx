"use client"

import React, {useEffect, useRef, useState} from 'react';
import IsometricMaze from "@/app/_components/IsometricMaze";
import {Button} from "@/components/ui/button";
import {GitHubIcon} from "@/app/_components/GitHubIcon";
import Link from "next/link";
import {LinkedinIcon} from "lucide-react";

const HeroBanner = ({heightPercent}: { heightPercent: number }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [height, setHeight] = useState(0);

    // First render is always server side, so we need useEffect to measure the rendered container height on the client
    useEffect(() => {
        const measured = containerRef.current?.clientHeight ?? (window.innerHeight / 100) * heightPercent;
        setHeight(measured);
    }, [heightPercent]);

    let maze = <></>;

    if (height > 0) {
        maze = <IsometricMaze height={height}/>;
    }

    const buttonSizeClass = "h-14 w-14";

    return (
        <div
            ref={containerRef}
            className={"relative bg-black overflow-hidden"}
            style={{height: `${heightPercent}vh`}}
        >
            <div className={"absolute w-full h-full bg-black opacity-30"}>
            </div>
            <div className={"absolute w-full h-full flex justify-center items-center text-white flex-col"}>
                <h1 className={"text-5xl block mb-2"}>
                    Dominic Wild
                </h1>
                <h2 className={"text-2xl"}>
                    Pragmatic Software Engineer
                </h2>
                <div className={"flex gap-x-2 mt-2"}>
                    <Button asChild className={`rounded-full ${buttonSizeClass} bg-transparent border !p-0 cursor-pointer`}>
                        <Link href={"https://github.com/dominicwild/"} target={"_blank"}>
                            <GitHubIcon className={"!h-8 !w-8"}/>
                        </Link>
                    </Button>
                    <Button asChild className={`rounded-full ${buttonSizeClass} bg-transparent border !p-0 cursor-pointer`}>
                        <Link href={"https://www.linkedin.com/in/dominic-wild-563576178/"} target={"_blank"}>
                            <LinkedinIcon className={"!h-8 !w-8"}/>
                        </Link>
                    </Button>
                </div>
            </div>

            <div>
                {maze}
            </div>
        </div>
    );
};

export default HeroBanner;
