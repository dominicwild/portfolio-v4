"use client"
import React, {useEffect, useRef, useState} from "react";
import {useOverlay} from "@/app/_components/OverlayContext";

let sharedObserver: IntersectionObserver | null = null;
const observedCallbacks = new WeakMap<Element, () => void>();

function observeCardVisibility(element: Element, onVisible: () => void) {
    if (sharedObserver === null) {
        sharedObserver = new IntersectionObserver((entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                const callback = observedCallbacks.get(entry.target);
                if (callback) {
                    observedCallbacks.delete(entry.target);
                    sharedObserver?.unobserve(entry.target);
                    callback();
                }
            }
        }, {rootMargin: "200px 0px"});
    }
    observedCallbacks.set(element, onVisible);
    sharedObserver.observe(element);
    return () => {
        observedCallbacks.delete(element);
        sharedObserver?.unobserve(element);
    };
}

function PopoutOverlayImage({imageUrl, originRect}: { imageUrl: string; originRect: DOMRect | null }) {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = containerRef.current;
        if (!el || !originRect || typeof el.animate !== "function") return;
        const target = el.getBoundingClientRect();
        if (target.width === 0 || target.height === 0) return;

        const dx = originRect.left + originRect.width / 2 - (target.left + target.width / 2);
        const dy = originRect.top + originRect.height / 2 - (target.top + target.height / 2);
        const scale = Math.min(originRect.width / target.width, originRect.height / target.height);

        el.animate(
            [
                {transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.7},
                {transform: "translate(0px, 0px) scale(1)", opacity: 1},
            ],
            {duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)"}
        );
    }, [originRect]);

    return (
        <div
            ref={containerRef}
            data-slot="card-image"
            className="flex items-center justify-center"
        >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
                src={imageUrl}
                alt=""
                className="object-contain max-h-[80vh] max-w-[80vw]"
            />
        </div>
    );
}

export const PopoutCard = ({imageUrl}: { imageUrl: string }) => {
    const [isPopout, setIsPopout] = useState(false);
    const [shouldLoad, setShouldLoad] = useState(false);
    const cardRef = useRef<HTMLDivElement>(null);
    const overlay = useOverlay();

    useEffect(() => {
        const card = cardRef.current;
        if (!card) return;
        return observeCardVisibility(card, () => setShouldLoad(true));
    }, []);

    // eslint-disable-next-line @next/next/no-img-element
    const image = <img src={imageUrl} alt="" loading="lazy" decoding="async" className="object-cover w-full h-full"/>;

    return (
        <div ref={cardRef} className={"relative group"} onClick={() => {
            const originRect = cardRef.current?.getBoundingClientRect() ?? null;
            setIsPopout(true);
            overlay.show(
                <PopoutOverlayImage imageUrl={imageUrl} originRect={originRect}/>,
                () => setIsPopout(false)
            );
        }}>
            <div
                className={`flex text-white justify-center items-center align-middle absolute top-0 left-0 inset-0 
                w-full h-full transition-opacity duration-100 opacity-0 hover:opacity-100 cursor-pointer
                 bg-black/50 z-20 rounded-t-xl`}>

                View Content
            </div>

            <div className={"h-[20rem]"}>
                {!isPopout && (
                    <div
                        data-slot="card-image"
                        className={"w-full overflow-hidden rounded-t-xl h-[20rem]"}
                    >
                        {shouldLoad ? image : <noscript>{image}</noscript>}
                    </div>
                )}
            </div>
        </div>
    )
}
