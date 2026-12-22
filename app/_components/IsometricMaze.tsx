"use client"

import type React from "react"
import {useEffect, useRef} from "react"

// Grid and cell configuration
const CELL_SIZE_DIVISOR = 8 // Controls the overall size of cells
const GRID_CELL_MULTIPLIER = 2 // Extends the grid beyond visible canvas
const ISOMETRIC_HEIGHT_RATIO = 0.5 // Controls the isometric height proportion
const ISOMETRIC_X_FACTOR = 2 // Divisor for X coordinate calculation in isometric projection
const ISOMETRIC_Y_FACTOR = 4 // Divisor for Y coordinate calculation in isometric projection

// Animation configuration. Both rates were tuned per frame at 60fps and are
// converted to per-second rates so the motion is identical at any refresh rate.
const REFERENCE_FRAME_RATE = 60
const ANIMATION_SPEED = 0.05 * REFERENCE_FRAME_RATE // radians per second
const BACKGROUND_FADE_PER_REFERENCE_FRAME = 0.1
const WAVE_FREQUENCY = 0.5 // Controls the frequency of the sine wave

// Visual styling
const NEON_CYAN = "rgba(0,255,255,.8)"
const NEON_MAGENTA = "rgba(255,0,255,.8)"
const NEON_YELLOW = "rgba(255,255,0,.5)"
const VERTICAL_LINES_COLOR = "rgba(255,255,255,.3)"

type MazeProps = {
    height?: number,
    width?: number,
}

type MazeLayout = {
    cellSize: number
    halfCell: number
    topFaceGradient: CanvasGradient
    cellCount: number
    posX: Float32Array
    posY: Float32Array
    phase: Float32Array
    maxHeight: Float32Array
}

const NeonIsometricMaze = ({height, width}: MazeProps) => {
    const canvasRef = useRef<HTMLCanvasElement>(null)

    useEffect(() => {
        const canvas = canvasRef.current
        if (!canvas) return

        const ctx = canvas.getContext("2d", {alpha: false})
        if (!ctx) return

        const parent = canvas.parentElement
        let animationTime = 0
        let lastFrameTime = performance.now()
        let animationFrameId = 0
        let running = false
        let canvasOnScreen = false
        let disposed = false

        const sizeCanvas = (): MazeLayout => {
            const targetWidth = Math.max(1, Math.round(width ?? parent?.clientWidth ?? window.innerWidth))
            const targetHeight = Math.max(1, Math.round(height ?? parent?.clientHeight ?? window.innerHeight))
            canvas.width = targetWidth
            canvas.height = targetHeight
            ctx.fillStyle = "#000000"
            ctx.fillRect(0, 0, targetWidth, targetHeight)

            const cellSize = Math.min(targetWidth, targetHeight) / CELL_SIZE_DIVISOR
            const halfCell = cellSize / 2
            const topFaceGradient = ctx.createLinearGradient(0, 0, 1, 0)
            topFaceGradient.addColorStop(0, NEON_CYAN)
            topFaceGradient.addColorStop(1, NEON_MAGENTA)

            const gridWidthCells = Math.ceil(targetWidth / cellSize) * GRID_CELL_MULTIPLIER
            const gridHeightCells = Math.ceil(targetHeight / (cellSize * ISOMETRIC_HEIGHT_RATIO)) * GRID_CELL_MULTIPLIER
            const maxDistance = Math.sqrt(gridWidthCells * gridWidthCells + gridHeightCells * gridHeightCells)
            const canvasCenterX = targetWidth / 2
            const canvasCenterY = targetHeight / 2
            const drawMargin = ctx.lineWidth

            const xs: number[] = []
            const ys: number[] = []
            const phases: number[] = []
            const maxHeights: number[] = []

            for (let yIndex = -gridHeightCells; yIndex < gridHeightCells; yIndex++) {
                for (let xIndex = -gridWidthCells; xIndex < gridWidthCells; xIndex++) {
                    const deltaX = xIndex - yIndex
                    const deltaY = xIndex + yIndex
                    const posX = canvasCenterX + (deltaX * cellSize) / ISOMETRIC_X_FACTOR
                    const posY = canvasCenterY + (deltaY * cellSize) / ISOMETRIC_Y_FACTOR

                    const offCanvas = posX + cellSize + drawMargin < 0
                        || posX - drawMargin > targetWidth
                        || posY + halfCell + drawMargin < 0
                        || posY - cellSize * 1.5 - drawMargin > targetHeight
                    if (offCanvas) continue

                    const distanceFromCenter = Math.sqrt(xIndex * xIndex + yIndex * yIndex)
                    const edgeFactor = 1 - distanceFromCenter / maxDistance
                    xs.push(posX)
                    ys.push(posY)
                    phases.push(distanceFromCenter * WAVE_FREQUENCY)
                    maxHeights.push(cellSize * edgeFactor)
                }
            }

            return {
                cellSize,
                halfCell,
                topFaceGradient,
                cellCount: xs.length,
                posX: Float32Array.from(xs),
                posY: Float32Array.from(ys),
                phase: Float32Array.from(phases),
                maxHeight: Float32Array.from(maxHeights),
            }
        }

        let layout = sizeCanvas()

        const drawMaze = () => {
            const {cellSize, halfCell, topFaceGradient, cellCount, posX, posY, phase, maxHeight} = layout

            ctx.fillStyle = topFaceGradient

            for (let i = 0; i < cellCount; i++) {
                const x = posX[i]
                const y = posY[i]
                const cellHeight = maxHeight[i] * Math.abs(Math.sin(phase[i] + animationTime))
                const topY = y - cellHeight

                ctx.beginPath()
                ctx.moveTo(x, topY)
                ctx.lineTo(x + halfCell, topY - halfCell)
                ctx.lineTo(x + cellSize, topY)
                ctx.lineTo(x + cellSize, y)
                ctx.lineTo(x + halfCell, y + halfCell)
                ctx.lineTo(x, y)
                ctx.closePath()

                ctx.setTransform(cellSize, cellHeight, -cellHeight, cellSize, x, topY)
                ctx.fill()
                ctx.resetTransform()

                ctx.strokeStyle = NEON_YELLOW
                ctx.stroke()

                ctx.beginPath()
                ctx.moveTo(x, y)
                ctx.lineTo(x, topY)
                ctx.moveTo(x + cellSize, y)
                ctx.lineTo(x + cellSize, topY)
                ctx.moveTo(x + halfCell, y + halfCell)
                ctx.lineTo(x + halfCell, topY - halfCell)
                ctx.strokeStyle = VERTICAL_LINES_COLOR
                ctx.stroke()
            }
        }

        const handleResize = () => {
            const nextWidth = Math.max(1, Math.round(width ?? parent?.clientWidth ?? window.innerWidth))
            const nextHeight = Math.max(1, Math.round(height ?? parent?.clientHeight ?? window.innerHeight))
            if (nextWidth === canvas.width && nextHeight === canvas.height) return
            layout = sizeCanvas()
            drawMaze()
        }

        const animate = (frameTime: DOMHighResTimeStamp) => {
            const deltaSeconds = (frameTime - lastFrameTime) / 1000
            lastFrameTime = frameTime
            animationTime += deltaSeconds * ANIMATION_SPEED

            const fadeAlpha = 1 - (1 - BACKGROUND_FADE_PER_REFERENCE_FRAME) ** (deltaSeconds * REFERENCE_FRAME_RATE)
            ctx.globalAlpha = fadeAlpha
            ctx.fillStyle = "#000000"
            ctx.fillRect(0, 0, canvas.width, canvas.height)
            ctx.globalAlpha = 1

            drawMaze()
            animationFrameId = requestAnimationFrame(animate)
        }

        const startAnimation = () => {
            if (running || disposed) return
            running = true
            lastFrameTime = performance.now()
            animationFrameId = requestAnimationFrame(animate)
        }

        const stopAnimation = () => {
            running = false
            cancelAnimationFrame(animationFrameId)
        }

        const syncAnimationToVisibility = () => {
            if (canvasOnScreen && document.visibilityState === "visible") {
                startAnimation()
            } else {
                stopAnimation()
            }
        }

        const observer = new IntersectionObserver((entries) => {
            canvasOnScreen = entries[entries.length - 1].isIntersecting
            syncAnimationToVisibility()
        })
        observer.observe(canvas)

        const resizeObserver = parent ? new ResizeObserver(handleResize) : null
        if (parent && resizeObserver) {
            resizeObserver.observe(parent)
        }

        document.addEventListener("visibilitychange", syncAnimationToVisibility)
        window.addEventListener("resize", handleResize)
        drawMaze()

        return () => {
            disposed = true
            observer.disconnect()
            resizeObserver?.disconnect()
            document.removeEventListener("visibilitychange", syncAnimationToVisibility)
            window.removeEventListener("resize", handleResize)
            stopAnimation()
        }
    }, [height, width])

    return (
        <canvas ref={canvasRef} className="block w-full"/>
    )
}

export default NeonIsometricMaze
