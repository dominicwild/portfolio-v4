"use client";

import React, {useEffect, useRef, useState} from "react";
import {useOverlay} from "@/app/_components/OverlayContext";
import type {ProjectMedia} from "@/app/_components/projectsData";

const LightboxVideo = ({
                           src,
                           poster,
                           startTime,
                       }: {
    src: string;
    poster: string;
    startTime: number;
}) => {
    const ref = useRef<HTMLVideoElement>(null);

    useEffect(() => {
        const video = ref.current;
        if (!video) return;
        const seekToStart = () => {
            if (startTime > 0 && Number.isFinite(video.duration) && startTime < video.duration) {
                video.currentTime = startTime;
            }
            video.play().catch(() => {});
        };
        if (video.readyState >= 1) {
            seekToStart();
        } else {
            video.addEventListener("loadedmetadata", seekToStart, {once: true});
            return () => video.removeEventListener("loadedmetadata", seekToStart);
        }
    }, [startTime]);

    return (
        <video
            ref={ref}
            src={src}
            poster={poster}
            autoPlay
            loop
            muted
            playsInline
            className="object-contain max-h-[80vh] max-w-[80vw]"
        />
    );
};

export const PopoutCard = ({
                               media,
                           }: {
    media: ProjectMedia;
}) => {
    const [isPopout, setIsPopout] = useState(false);
    const [shouldLoadAnimated, setShouldLoadAnimated] = useState(false);
    const [isVideoVisible, setIsVideoVisible] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const overlay = useOverlay();

    const isAnimated = media.kind === "video" || media.kind === "animated-image";

    useEffect(() => {
        if (!isAnimated) return;
        const node = containerRef.current;
        if (!node) return;

        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[entries.length - 1];
                if (!entry) return;
                if (entry.isIntersecting) {
                    setShouldLoadAnimated(true);
                    setIsVideoVisible(true);
                } else {
                    setIsVideoVisible(false);
                }
            },
            {rootMargin: "200px 0px"}
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [isAnimated]);

    useEffect(() => {
        if (media.kind !== "video" || !shouldLoadAnimated) return;
        const video = videoRef.current;
        if (!video) return;
        if (isVideoVisible && !isPopout) {
            video.play().catch(() => {});
        } else {
            video.pause();
        }
    }, [media.kind, shouldLoadAnimated, isVideoVisible, isPopout]);

    const openLightbox = () => {
        setIsPopout(true);
        const startTime = videoRef.current?.currentTime ?? 0;

        let lightboxContent: React.ReactNode;
        if (media.kind === "video") {
            lightboxContent = (
                <div data-slot="card-image" className="flex items-center justify-center">
                    <LightboxVideo src={media.src} poster={media.poster} startTime={startTime}/>
                </div>
            );
        } else {
            lightboxContent = (
                <div data-slot="card-image" className="flex items-center justify-center">
                    <img
                        src={media.full}
                        alt=""
                        className="object-contain max-h-[80vh] max-w-[80vw]"
                    />
                </div>
            );
        }

        overlay.show({
            content: lightboxContent,
            getOriginRect: () => containerRef.current?.getBoundingClientRect() ?? null,
            onClose: () => setIsPopout(false),
        });
    };

    let cardMedia: React.ReactNode;
    if (media.kind === "video") {
        cardMedia = shouldLoadAnimated ? (
            <video
                ref={videoRef}
                src={media.src}
                poster={media.poster}
                autoPlay
                loop
                muted
                playsInline
                preload="auto"
                className="object-cover w-full h-full"
            />
        ) : (
            <div className="w-full h-full bg-neutral-100"/>
        );
    } else if (media.kind === "image") {
        cardMedia = (
            <img
                src={media.card1x}
                srcSet={`${media.card1x} 1x, ${media.card2x} 2x`}
                loading="lazy"
                decoding="async"
                alt=""
                className="object-cover w-full h-full"
            />
        );
    } else {
        cardMedia = shouldLoadAnimated ? (
            <img
                src={media.src}
                decoding="async"
                alt=""
                className="object-cover w-full h-full"
            />
        ) : (
            <div className="w-full h-full bg-neutral-100"/>
        );
    }

    return (
        <div ref={containerRef} className={"relative group"} onClick={openLightbox}>
            <div
                className={`flex text-white justify-center items-center align-middle absolute top-0 left-0 inset-0 
                w-full h-full transition-all duration-100 opacity-0 hover:opacity-100 cursor-pointer
                 bg-black/50 z-20 rounded-t-xl`}>
                View Content
            </div>

            <div className={`h-[20rem] ${isPopout ? "invisible" : ""}`}>
                <div
                    data-slot="card-image"
                    className={"w-full overflow-hidden rounded-t-xl h-[20rem]"}
                >
                    {cardMedia}
                </div>
            </div>
        </div>
    );
};
