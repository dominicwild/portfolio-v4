"use client"

import React, {useEffect, useRef, useState} from 'react';
import IsometricMaze from "@/app/_components/IsometricMaze";
import {Button} from "@/components/ui/button";
import {GitHubIcon} from "@/app/_components/GitHubIcon";
import Link from "next/link";
import {LinkedinIcon} from "lucide-react";

const HeroBanner = ({heightPercent}: { heightPercent: number }) => {
    const heroRef = useRef<HTMLDivElement>(null)
    const [height, setHeight] = useState(0)

    useEffect(() => {
        const hero = heroRef.current
        if (!hero) return

        const syncHeight = () => {
            setHeight(Math.round(hero.clientHeight))
        }

        syncHeight()

        const observer = new ResizeObserver(syncHeight)
        observer.observe(hero)
        return () => observer.disconnect()
    }, [heightPercent])

    const buttonSizeClass = "h-14 w-14"

    return (
        <div
            ref={heroRef}
            className={"relative flex justify-center items-center overflow-hidden"}
            style={{minHeight: `${heightPercent}vh`}}
        >
            <div className={"absolute inset-0"}>
                {height > 0 && <IsometricMaze height={height}/>}
            </div>
            <div className={"absolute inset-0 bg-black opacity-30"}/>
            <div className={"z-10 flex justify-center items-center text-white flex-col py-2"}>
                <h1 className={"text-5xl block mb-2"}>
                    Dominic Wild
                </h1>
                <h2 className={"text-2xl"}>
                    Pragmatic Software Engineer
                </h2>
                {/*<h3 className={"text-sm block text-gray-300"}>*/}
                {/*    {new Date().getFullYear() - 2019} years experience in the industry*/}
                {/*</h3>*/}
                <div className={"flex gap-x-2 mt-2"}>
                    <Button asChild className={`rounded-full ${buttonSizeClass} bg-transparent border !p-0 cursor-pointer`}>
                        <Link href={"https://github.com/dominicwild/"} target={"_blank"}>
                            <GitHubIcon className={"!h-8 !w-8"}/>
                        </Link>
                    </Button>
                    <Button asChild className={`rounded-full ${buttonSizeClass} bg-transparent border !p-0 cursor-pointer`}>
                        <Link aria-label="LinkedIn" href={"https://www.linkedin.com/in/dominic-wild-563576178/"} target={"_blank"}>
                            <LinkedinIcon className={"!h-8 !w-8"}/>
                        </Link>
                    </Button>
                </div>
            </div>
        </div>
    );
};

export default HeroBanner;