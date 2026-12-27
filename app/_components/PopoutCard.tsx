"use client"
import {motion} from "motion/react";
import React, {useEffect, useRef, useState} from "react";
import {useOverlay} from "@/app/_components/OverlayContext";

export const PopoutCard = ({imageUrl}: { imageUrl: string }) => {
    const [isPopout, setIsPopout] = useState(false);
    const [shouldLoad, setShouldLoad] = useState(false);
    const cardRef = useRef<HTMLDivElement>(null);
    const overlay = useOverlay();

    useEffect(() => {
        const card = cardRef.current;
        if (!card) return;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some(entry => entry.isIntersecting)) {
                setShouldLoad(true);
                observer.disconnect();
            }
        }, {rootMargin: "200px 0px"});
        observer.observe(card);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        overlay.addOnHideCallback(() => {
            setIsPopout(false);
        })
    }, [setIsPopout])

    const image = <img src={imageUrl} loading="lazy" className="object-cover w-full h-full"/>;
    let imageToRender = <></>

    if (!isPopout) {
        imageToRender = (
            <motion.div className={""} layoutId={imageUrl}>
                <div
                    data-slot="card-image"
                    className={"w-full overflow-hidden rounded-t-xl h-[20rem]"}
                >
                    {shouldLoad ? image : <noscript>{image}</noscript>}
                </div>
            </motion.div>
        )
    }

    return (
        <div ref={cardRef} className={"relative group"}>
            <button type="button" aria-haspopup="dialog" onClick={() => {
                setIsPopout(true)
                overlay.show(
                    <motion.div
                        data-slot="card-image"
                        className={"flex items-center justify-center"}
                        layoutId={imageUrl}
                    >
                        <img
                            src={imageUrl}
                            className="object-contain max-h-[80vh] max-w-[80vw]"
                        />
                    </motion.div>
                )
            }}
                className={`flex text-white justify-center items-center align-middle absolute top-0 left-0 inset-0 
                w-full h-full  transition-all duration-100 opacity-0 hover:opacity-100 focus-visible:opacity-100 cursor-pointer
                 bg-black/50 z-20 rounded-t-xl`}>

                View Content
            </button>

            <div className={"h-[20rem]"}>
                {imageToRender}
            </div>
        </div>
    )
}
