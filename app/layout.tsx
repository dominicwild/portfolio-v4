import type {Metadata} from "next";
import {Montserrat} from "next/font/google";
import {preconnect} from "react-dom";
import "./globals.css";
import {OverlayProvider} from "@/app/_components/OverlayContext";
import {Analytics} from "@vercel/analytics/next";
import {VisitTracker} from "@/app/_components/visit-tracker";


export const metadata: Metadata = {
    title: "Dominic Portfolio",
};

const montserrat = Montserrat({
    subsets: ['latin'],
    weight: ['400', '500', '700'],
    variable: '--font-montserrat',
    display: 'swap',
})

export default function RootLayout({children,}: Readonly<{
    children: React.ReactNode;
}>) {
    preconnect("https://cdn.jsdelivr.net");
    return (
        <html lang="en">
        <body
            className={`${montserrat.className} antialiased`}
        >
        <Analytics/>
        <OverlayProvider>
            {children}
        </OverlayProvider>
        <VisitTracker privatePaths={[]}/>
        </body>
        </html>
    );
}
