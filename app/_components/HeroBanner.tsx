import React from 'react';
import IsometricMaze from "@/app/_components/IsometricMaze";
import {Button} from "@/components/ui/button";
import {GitHubIcon} from "@/app/_components/GitHubIcon";
import {LinkedinIcon} from "lucide-react";

const HeroBanner = ({heightPercent}: { heightPercent: number }) => {
    const buttonSizeClass = "h-14 w-14"

    return (
        <div
            className={"relative flex justify-center items-center overflow-hidden"}
            style={{minHeight: `${heightPercent}vh`}}
        >
            <div className={"absolute inset-0"}>
                <IsometricMaze/>
            </div>
            <div className={"absolute inset-0 bg-black opacity-30"}/>
            <div className={"z-10 flex justify-center items-center text-white flex-col py-2"}>
                <h1 className={"text-5xl block mb-2"}>
                    Dominic Wild
                </h1>
                <h2 className={"text-2xl"}>
                    Pragmatic Software Engineer
                </h2>
                <div className={"flex gap-x-2 mt-2"}>
                    <Button asChild className={`rounded-full ${buttonSizeClass} bg-transparent border !p-0 cursor-pointer`}>
                        <a href={"https://github.com/dominicwild/"} target={"_blank"} rel={"noopener noreferrer"}>
                            <GitHubIcon className={"!h-8 !w-8"}/>
                        </a>
                    </Button>
                    <Button asChild className={`rounded-full ${buttonSizeClass} bg-transparent border !p-0 cursor-pointer`}>
                        <a href={"https://www.linkedin.com/in/dominic-wild-563576178/"} target={"_blank"} rel={"noopener noreferrer"}>
                            <LinkedinIcon className={"!h-8 !w-8"}/>
                        </a>
                    </Button>
                </div>
            </div>
        </div>
    );
};

export default HeroBanner;