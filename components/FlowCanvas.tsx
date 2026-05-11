// @ts-nocheck
"use client";

import { useEffect, useRef } from "react";
import type { OceanCurrentData } from "@/lib/ocean-current-data";

type FlowCanvasProps = {
  data: OceanCurrentData;
  hour?: number;
  layer?: "speed" | "temp" | "risk";
  schemeIndex?: number;
  onMetricsChange?: (metrics: { speed: number; direction: string; angle: number }) => void;
};

export function FlowCanvas({
  data,
  hour: initialHour = 12,
  layer: initialLayer = "speed",
  schemeIndex: initialSchemeIndex = 0,
  onMetricsChange
}: FlowCanvasProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let animationFrameId = 0;
const root = rootRef.current;
        if (!root) return;
        const canvas = root.querySelector("#flowCanvas");
        if (!(canvas instanceof HTMLCanvasElement)) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const range = root.querySelector("#hourRange");
        const hourLabel = root.querySelector("#hourLabel");
        const play = root.querySelector("#play");
        const playIcon = root.querySelector("#playIcon");
        const forecastItems = Array.from(root.querySelectorAll(".forecast-item"));
        const layerButtons = Array.from(root.querySelectorAll(".layer-btn"));
        const speedEl = root.querySelector("#speed");
        const directionEl = root.querySelector("#direction");
        const tempEl = root.querySelector("#temp");
        const riskEl = root.querySelector("#risk");
        const scoreEl = root.querySelector("#score");
        const schemeType = root.querySelector("#schemeType");
        const schemeName = root.querySelector("#schemeName");
        const schemeDesc = root.querySelector("#schemeDesc");
        const modelChip = root.querySelector("#modelChip");
        const rmseEl = root.querySelector("#rmse");
        const assimilationEl = root.querySelector("#assimilation");
        const feasibilityEl = root.querySelector("#feasibility");
        const windowSizeEl = root.querySelector("#windowSize");
        const schemeDots = Array.from(root.querySelectorAll(".scheme-dot"));
        const legendTitle = root.querySelector("#legendTitle");
        const legendScale = root.querySelector("#legendScale");
        const legendRange = root.querySelector("#legendRange");
        const needle = root.querySelector("#needle");
        let width = 0;
        let height = 0;
        let particles = [];
        let layer = initialLayer;
        let schemeIndex = initialSchemeIndex;
        let hour = initialHour;
        let playing = false;
        const currentData = data;
        const frameCount = currentData?.time?.length || 1;
    
        const schemes = [
          {
            name: "FVCOM + LSTM",
            desc: "FVCOM 先拟合你的 u/v 基准流场，再由 LSTM 外推未来 6 小时。",
            chip: "基准方案：贴合主流向，局部涡动和突变会被平滑",
            score: 86,
            rmse: "0.12",
            assimilation: "91%",
            feasibility: "88%",
            window: "6h",
            flowGain: 1,
            turbulence: 0.18,
            plume: 0.35
          },
          {
            name: "FVCOM + 条件扩散模型（CDM）",
            desc: "FVCOM 拟合你的基准流场后，CDM 按条件扰动采样修正未来场。",
            chip: "优选方案：更贴近原始流速集中的涡动、回流和扩散结构",
            score: 93,
            rmse: "0.08",
            assimilation: "95%",
            feasibility: "97%",
            window: "6h",
            flowGain: 0.92,
            turbulence: 0.48,
            plume: 1
          }
        ];
    
        const layerMeta = {
          speed: {
            title: "流速色标 m/s",
            range: ["0.1", "0.5", "0.9", "1.3+"],
            scaleClass: ""
          },
          temp: {
            title: "温度色标 °C",
            range: ["14.5", "15.5", "16.5", "17.5+"],
            scaleClass: "temp"
          },
          risk: {
            title: "异常指数",
            range: ["低", "关注", "偏高", "预警"],
            scaleClass: "risk"
          }
        };
    
        function resize() {
          const rect = canvas.getBoundingClientRect();
          const dpr = window.devicePixelRatio || 1;
          width = rect.width;
          height = rect.height;
          canvas.width = Math.floor(width * dpr);
          canvas.height = Math.floor(height * dpr);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          seedParticles();
        }
    
        function seedParticles() {
          const count = Math.max(180, Math.floor((width * height) / 2600));
          particles = Array.from({ length: count }, () => ({
            x: Math.random() * width,
            y: Math.random() * height,
            age: Math.random() * 100,
            speed: 0.5 + Math.random() * 1.5
          }));
        }
    
        function clamp(value, min, max) {
          return Math.max(min, Math.min(max, value));
        }
    
        function dataTime(t, offsetHours = 0) {
          const simulatedHours = hour + offsetHours + t * 0.00018;
          return ((simulatedHours % frameCount) + frameCount) % frameCount;
        }
    
        function dataFrame(t, offsetHours = 0) {
          return Math.floor(dataTime(t, offsetHours));
        }
    
        function framePair(t, offsetHours = 0) {
          const value = dataTime(t, offsetHours);
          const f0 = Math.floor(value);
          const f1 = (f0 + 1) % frameCount;
          return { f0, f1, mix: value - f0 };
        }
    
        function sampleGrid(field, gx, gy, frame) {
          const ny = field.length;
          const nx = field[0].length;
          const x = clamp(gx, 0, nx - 1);
          const y = clamp(gy, 0, ny - 1);
          const x0 = Math.floor(x);
          const y0 = Math.floor(y);
          const x1 = Math.min(nx - 1, x0 + 1);
          const y1 = Math.min(ny - 1, y0 + 1);
          const tx = x - x0;
          const ty = y - y0;
          const a = field[y0][x0][frame] * (1 - tx) + field[y0][x1][frame] * tx;
          const b = field[y1][x0][frame] * (1 - tx) + field[y1][x1][frame] * tx;
          return a * (1 - ty) + b * ty;
        }
    
        function sampleGridTime(field, gx, gy, frames) {
          const a = sampleGrid(field, gx, gy, frames.f0);
          const b = sampleGrid(field, gx, gy, frames.f1);
          return a * (1 - frames.mix) + b * frames.mix;
        }
    
        function sampleCurrent(x, y, t, offsetHours = 0) {
          if (!currentData) return { vx: 0, vy: 0 };
          const gx = (x / width) * (currentData.lon.length - 1);
          const gy = (y / height) * (currentData.lat.length - 1);
          const frames = framePair(t, offsetHours);
          return {
            vx: sampleGridTime(currentData.u, gx, gy, frames),
            vy: -sampleGridTime(currentData.v, gx, gy, frames)
          };
        }
    
        function frameStats(t) {
          if (!currentData) return { speed: 0, direction: "E" };
          const frames = framePair(t, 0);
          return statsForFrames(frames);
        }
    
        function statsForHour(targetHour) {
          return statsForFrames(framePair(0, targetHour - hour));
        }
    
        function statsForFrames(frames) {
          let speedSum = 0;
          let uSum = 0;
          let vSum = 0;
          let count = 0;
          for (let y = 0; y < currentData.u.length; y++) {
            for (let x = 0; x < currentData.u[y].length; x++) {
              const uVal = currentData.u[y][x][frames.f0] * (1 - frames.mix) + currentData.u[y][x][frames.f1] * frames.mix;
              const vVal = currentData.v[y][x][frames.f0] * (1 - frames.mix) + currentData.v[y][x][frames.f1] * frames.mix;
              speedSum += Math.hypot(uVal, vVal);
              uSum += uVal;
              vSum += vVal;
              count += 1;
            }
          }
          const angle = (Math.atan2(vSum, uSum) * 180 / Math.PI + 360) % 360;
          const dirs = ["E", "NE", "N", "NW", "W", "SW", "S", "SE"];
          const direction = dirs[Math.round(angle / 45) % dirs.length];
          return { speed: speedSum / count, direction, angle };
        }
    
        function fvcomFitAt(x, y, t, offsetHours = 0) {
          const center = sampleCurrent(x, y, t, offsetHours);
          const east = sampleCurrent(x + width * 0.055, y, t, offsetHours);
          const west = sampleCurrent(x - width * 0.055, y, t, offsetHours);
          const north = sampleCurrent(x, y - height * 0.055, t, offsetHours);
          const south = sampleCurrent(x, y + height * 0.055, t, offsetHours);
          const tide = Math.sin((hour + offsetHours) / 12.42 * Math.PI * 2 + t * 0.001);
          return {
            vx: center.vx * 0.58 + (east.vx + west.vx + north.vx + south.vx) * 0.105 + tide * 0.018,
            vy: center.vy * 0.58 + (east.vy + west.vy + north.vy + south.vy) * 0.105 - tide * 0.014
          };
        }
    
        function vectorAt(x, y, t) {
          const nx = x / width - 0.5;
          const ny = y / height - 0.5;
          const scheme = schemes[schemeIndex];
          const fvcom = fvcomFitAt(x, y, t, 6);
          const observedFuture = sampleCurrent(x, y, t, 6);
          const cdmWake = Math.exp(-Math.pow(nx - 0.06, 2) * 34 - Math.pow(ny - 0.03, 2) * 18) * scheme.plume;
          const cdmRipple = Math.sin(nx * 22 - t * 0.018 + hour * 0.09) * Math.cos(ny * 18 + t * 0.012) * scheme.turbulence;
          const blend = schemeIndex === 0 ? 0.28 : 0.72;
          return {
            vx: (fvcom.vx * (1 - blend) + observedFuture.vx * blend - cdmWake * 0.05 + cdmRipple * 0.025) * scheme.flowGain,
            vy: (fvcom.vy * (1 - blend) + observedFuture.vy * blend + cdmWake * 0.06 - cdmRipple * 0.018) * scheme.flowGain
          };
        }
    
        function colorFor(value) {
          if (layer === "temp") return value > 1.15 ? "#f7c96c" : value > 0.8 ? "#72d6a0" : value > 0.55 ? "#33d6e5" : "#2f85d6";
          if (layer === "risk") return value > 1.15 ? "#ff8d72" : value > 0.8 ? "#f7c96c" : value > 0.55 ? "#72d6a0" : "#2f85d6";
          return value > 1.25 ? "#ff8d72" : value > 0.95 ? "#f7c96c" : value > 0.65 ? "#72d6a0" : "#33d6e5";
        }
    
        function observedVectorAt(x, y, t) {
          return sampleCurrent(x, y, t, 0);
        }
    
        function tempFieldAt(x, y, t) {
          const nx = x / width;
          const ny = y / height;
          const coastalWarmTongue = Math.exp(-Math.pow(nx - 0.58, 2) * 18 - Math.pow(ny - 0.42, 2) * 16);
          const offshoreCool = Math.exp(-Math.pow(nx - 0.23, 2) * 9 - Math.pow(ny - 0.7, 2) * 6);
          const tidalDrift = Math.sin(nx * 5 + ny * 3 + t * 0.004 + hour * 0.08) * 0.18;
          return 15.1 + ny * 1.8 + coastalWarmTongue * 1.1 - offshoreCool * 0.75 + tidalDrift;
        }
    
        function riskFieldAt(x, y, t) {
          const nx = x / width;
          const ny = y / height;
          const pulse = 0.72 + Math.sin(t * 0.005 + hour * 0.15) * 0.18;
          const harborRisk = Math.exp(-Math.pow(nx - 0.56, 2) * 22 - Math.pow(ny - 0.43, 2) * 16) * pulse;
          const returnFlowRisk = Math.exp(-Math.pow(nx - 0.72, 2) * 18 - Math.pow(ny - 0.58, 2) * 10) * (schemeIndex === 0 ? 0.58 : 0.36);
          const observationGap = Math.exp(-Math.pow(nx - 0.64, 2) * 28 - Math.pow(ny - 0.62, 2) * 28) * 0.36;
          return Math.min(1.45, 0.28 + harborRisk + returnFlowRisk + observationGap);
        }
    
        function drawLand() {
          ctx.save();
          const grad = ctx.createLinearGradient(0, 0, width, height * 0.36);
          grad.addColorStop(0, "#24483d");
          grad.addColorStop(1, "#376a52");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(width, 0);
          ctx.lineTo(width, height * 0.3);
          ctx.bezierCurveTo(width * 0.88, height * 0.27, width * 0.78, height * 0.36, width * 0.66, height * 0.33);
          ctx.bezierCurveTo(width * 0.56, height * 0.3, width * 0.48, height * 0.43, width * 0.39, height * 0.36);
          ctx.bezierCurveTo(width * 0.28, height * 0.29, width * 0.2, height * 0.42, width * 0.08, height * 0.35);
          ctx.bezierCurveTo(width * 0.03, height * 0.32, width * 0.01, height * 0.27, 0, height * 0.28);
          ctx.closePath();
          ctx.fill();
    
          ctx.strokeStyle = "rgba(190, 232, 219, 0.22)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, height * 0.28);
          ctx.bezierCurveTo(width * 0.08, height * 0.38, width * 0.22, height * 0.31, width * 0.35, height * 0.36);
          ctx.bezierCurveTo(width * 0.48, height * 0.42, width * 0.54, height * 0.29, width * 0.66, height * 0.33);
          ctx.bezierCurveTo(width * 0.78, height * 0.37, width * 0.88, height * 0.27, width, height * 0.3);
          ctx.stroke();
    
          drawMapLandmarks();
          ctx.restore();
        }
    
        function drawLabel(x, y, text, align = "center") {
          ctx.save();
          ctx.font = "11px Microsoft YaHei, sans-serif";
          const textWidth = ctx.measureText(text).width;
          const left = align === "center" ? x - textWidth / 2 - 6 : x + 8;
          ctx.fillStyle = "rgba(5, 24, 37, 0.72)";
          ctx.strokeStyle = "rgba(142, 214, 229, 0.24)";
          ctx.beginPath();
          ctx.roundRect(left, y - 17, textWidth + 12, 22, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#d9f7fb";
          ctx.fillText(text, left + 6, y - 2);
          ctx.restore();
        }
    
        function drawMapLandmarks() {
          const landmarks = [
            { x: 0.2, y: 0.32, label: "北戴河海滨", kind: "beach" },
            { x: 0.47, y: 0.31, label: "海港区", kind: "city" },
            { x: 0.56, y: 0.36, label: "秦皇岛港", kind: "port" },
            { x: 0.84, y: 0.29, label: "山海关", kind: "pass" },
            { x: 0.9, y: 0.33, label: "老龙头", kind: "pass" }
          ];
    
          ctx.fillStyle = "rgba(201, 226, 198, 0.2)";
          ctx.beginPath();
          ctx.ellipse(width * 0.18, height * 0.41, 32, 9, -0.12, 0, Math.PI * 2);
          ctx.fill();
    
          for (const item of landmarks) {
            const x = item.x * width;
            const y = item.y * height;
            if (item.kind === "port") {
              ctx.strokeStyle = "rgba(247, 201, 108, 0.7)";
              ctx.lineWidth = 4;
              for (let i = 0; i < 3; i++) {
                ctx.beginPath();
                ctx.moveTo(x + i * 14, y - 4);
                ctx.lineTo(x + i * 14 + 4, y + 56);
                ctx.stroke();
              }
              ctx.fillStyle = "rgba(247, 201, 108, 0.45)";
              ctx.fillRect(x - 28, y - 10, 72, 12);
            } else if (item.kind === "city") {
              ctx.fillStyle = "rgba(221, 237, 232, 0.22)";
              for (let i = 0; i < 12; i++) {
                ctx.fillRect(x - 42 + (i % 4) * 20, y - 26 + Math.floor(i / 4) * 13, 13, 8);
              }
            } else if (item.kind === "pass") {
              ctx.strokeStyle = "rgba(221, 237, 232, 0.35)";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(x - 26, y - 8);
              ctx.lineTo(x + 20, y + 8);
              ctx.stroke();
            }
            drawLabel(x, y - 20, item.label);
          }
        }
    
        function drawHeat(t) {
          const step = layer === "speed" ? 30 : 36;
          const scheme = schemes[schemeIndex];
          for (let y = 0; y < height; y += step) {
            for (let x = 0; x < width; x += step) {
              const v = vectorAt(x, y, t);
              let mag = Math.min(1.5, Math.hypot(v.vx, v.vy));
              const plume = Math.exp(-Math.pow(x / width - 0.56, 2) * 30 - Math.pow(y / height - 0.45, 2) * 14) * scheme.plume;
              if (layer === "temp") mag = (tempFieldAt(x, y, t) - 14.3) / 3.1;
              if (layer === "risk") mag = riskFieldAt(x, y, t);
              if (schemeIndex === 1 && layer !== "risk") mag += plume * 0.28;
              ctx.fillStyle = colorFor(mag);
              ctx.globalAlpha = layer === "speed" ? 0.12 + mag * 0.16 : 0.08 + mag * 0.12;
              ctx.beginPath();
              ctx.arc(x, y, step * (0.58 + mag * 0.34), 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
        }
    
        function drawSchemeOverlay(t) {
          ctx.save();
          if (layer !== "speed") {
            ctx.restore();
            return;
          }
          if (schemeIndex === 0) {
            ctx.strokeStyle = "rgba(159, 194, 203, 0.16)";
            ctx.lineWidth = 1;
            for (let i = 0; i < 7; i++) {
              const y = height * (0.44 + i * 0.07);
              ctx.beginPath();
              ctx.moveTo(width * 0.18, y);
              ctx.bezierCurveTo(width * 0.38, y - 22, width * 0.62, y + 18, width * 0.86, y - 4);
              ctx.stroke();
            }
          } else {
            const cx = width * 0.56;
            const cy = height * 0.45;
            const pulse = 12 + Math.sin(t * 0.03) * 4;
            const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, width * 0.22);
            grad.addColorStop(0, "rgba(51, 214, 229, 0.22)");
            grad.addColorStop(0.55, "rgba(247, 201, 108, 0.12)");
            grad.addColorStop(1, "rgba(51, 214, 229, 0)");
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.ellipse(cx + pulse, cy + 38, width * 0.28, height * 0.15, 0.32, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "rgba(51, 214, 229, 0.34)";
            ctx.lineWidth = 1.2;
            for (let i = 0; i < 4; i++) {
              ctx.beginPath();
              ctx.ellipse(cx + i * 18, cy + 28 + i * 9, 48 + i * 18, 18 + i * 7, 0.35, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
          ctx.restore();
        }
    
        function drawArrow(x, y, vx, vy, color, alpha, scale = 8) {
          const angle = Math.atan2(vy, vx);
          const mag = Math.min(1.8, Math.hypot(vx, vy));
          const len = 12 + mag * scale;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(angle);
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = color;
          ctx.fillStyle = color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-len * 0.45, 0);
          ctx.lineTo(len * 0.45, 0);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(len * 0.45, 0);
          ctx.lineTo(len * 0.26, -4);
          ctx.lineTo(len * 0.26, 4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
    
        function drawVelocityArrows(t) {
          if (layer !== "speed") return;
          ctx.save();
          const gap = Math.max(68, Math.min(88, width / 9));
          for (let y = height * 0.42; y < height * 0.9; y += gap) {
            for (let x = width * 0.12; x < width * 0.94; x += gap) {
              const observed = observedVectorAt(x, y, t);
              const predicted = vectorAt(x + 10, y + 8, t + 320);
              drawArrow(x - 8, y - 6, observed.vx, observed.vy, "#edfaff", 0.72, 18);
              drawArrow(x + 10, y + 9, predicted.vx, predicted.vy, schemeIndex === 0 ? "#f7c96c" : "#33d6e5", 0.86, 22);
            }
          }
          drawArrow(width * 0.72, height * 0.84, 1, 0, "#edfaff", 0.78, 12);
          drawLabel(width * 0.72 + 48, height * 0.84 + 4, "实测箭头", "left");
          drawArrow(width * 0.72, height * 0.9, 1, 0, schemeIndex === 0 ? "#f7c96c" : "#33d6e5", 0.86, 12);
          drawLabel(width * 0.72 + 48, height * 0.9 + 4, schemeIndex === 0 ? "LSTM预测" : "CDM预测", "left");
          ctx.restore();
        }
    
        function drawFlowStreamlines(t) {
          if (layer !== "speed") return;
          ctx.save();
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          const rows = 7;
          const cols = 11;
          const dashPhase = (t * 0.011) % 24;
          const headPhase = (t * 0.00018) % 1;
          for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
              let x = width * (0.11 + col * 0.078 + Math.sin(row * 1.7) * 0.012);
              let y = height * (0.42 + row * 0.072 + Math.cos(col * 1.3) * 0.01);
              const points = [];
              for (let step = 0; step < 12; step++) {
                if (x < width * 0.06 || x > width * 0.96 || y < height * 0.34 || y > height * 0.95) break;
                points.push([x, y]);
                const v = vectorAt(x, y, 0);
                const mag = Math.max(0.18, Math.hypot(v.vx, v.vy));
                x += (v.vx / mag) * (8 + mag * 12);
                y += (v.vy / mag) * (8 + mag * 12);
              }
              if (points.length < 3) continue;
              let pathLength = 0;
              for (let i = 1; i < points.length; i++) {
                pathLength += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
              }
              if (pathLength > width * 0.42) continue;
              const sample = vectorAt(points[0][0], points[0][1], t);
              const mag = Math.min(1.5, Math.hypot(sample.vx, sample.vy));
              const baseColor = schemeIndex === 0 ? "247, 201, 108" : "102, 218, 226";
              ctx.strokeStyle = `rgba(${baseColor}, ${0.055 + mag * 0.055})`;
              ctx.lineWidth = 1 + mag * 0.7;
              ctx.setLineDash([]);
              ctx.beginPath();
              ctx.moveTo(points[0][0], points[0][1]);
              for (let i = 1; i < points.length - 1; i++) {
                const midX = (points[i][0] + points[i + 1][0]) / 2;
                const midY = (points[i][1] + points[i + 1][1]) / 2;
                ctx.quadraticCurveTo(points[i][0], points[i][1], midX, midY);
              }
              ctx.stroke();
    
              ctx.strokeStyle = `rgba(${baseColor}, ${0.16 + mag * 0.1})`;
              ctx.lineWidth = 1.05 + mag * 0.65;
              ctx.setLineDash([8, 22]);
              ctx.lineDashOffset = -(dashPhase + row * 2.2 + col * 1.1);
              ctx.beginPath();
              ctx.moveTo(points[0][0], points[0][1]);
              for (let i = 1; i < points.length - 1; i++) {
                const midX = (points[i][0] + points[i + 1][0]) / 2;
                const midY = (points[i][1] + points[i + 1][1]) / 2;
                ctx.quadraticCurveTo(points[i][0], points[i][1], midX, midY);
              }
              ctx.stroke();
    
              const localPhase = (headPhase + row * 0.13 + col * 0.07) % 1;
              const headIndex = Math.min(points.length - 2, Math.max(1, Math.floor(localPhase * points.length)));
              const head = points[headIndex];
              ctx.setLineDash([]);
              ctx.globalAlpha = 0.18 + mag * 0.16;
              ctx.fillStyle = schemeIndex === 0 ? "#f7c96c" : "#8ee6ed";
              ctx.beginPath();
              ctx.arc(head[0], head[1], 1.3 + mag * 1.1, 0, Math.PI * 2);
              ctx.fill();
              ctx.globalAlpha = 1;
            }
          }
          ctx.setLineDash([]);
          ctx.restore();
        }
    
        function drawTemperatureDynamics(t) {
          if (layer !== "temp") return;
          ctx.save();
          for (let i = 0; i < 5; i++) {
            const temp = 15 + i * 0.55;
            ctx.strokeStyle = i > 2 ? "rgba(247, 201, 108, 0.46)" : "rgba(217, 247, 251, 0.28)";
            ctx.lineWidth = i === 3 ? 1.8 : 1;
            ctx.beginPath();
            for (let x = width * 0.12; x <= width * 0.92; x += 24) {
              const phase = t * 0.003 + hour * 0.08 + i * 0.9;
              const y = height * (0.42 + i * 0.09) + Math.sin(x * 0.014 + phase) * 18 + Math.cos(x * 0.006 - phase) * 10;
              if (x === width * 0.12) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
            drawLabel(width * 0.14, height * (0.42 + i * 0.09) - 8, `${temp.toFixed(1)}°C`, "left");
          }
    
          const tongueX = width * (0.5 + Math.sin(t * 0.002 + hour * 0.06) * 0.05);
          const tongueY = height * 0.48;
          const grad = ctx.createRadialGradient(tongueX, tongueY, 10, tongueX, tongueY, width * 0.3);
          grad.addColorStop(0, "rgba(247, 201, 108, 0.34)");
          grad.addColorStop(0.45, "rgba(114, 214, 160, 0.13)");
          grad.addColorStop(1, "rgba(47, 133, 214, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(tongueX + 34, tongueY + 42, width * 0.34, height * 0.13, 0.28, 0, Math.PI * 2);
          ctx.fill();
          drawLabel(tongueX + 90, tongueY + 20, "沿岸暖舌漂移", "left");
          ctx.restore();
        }
    
        function drawRiskDynamics(t) {
          if (layer !== "risk") return;
          ctx.save();
          const zones = [
            { x: 0.56, y: 0.43, r: 54, label: "港外异常扩散" },
            { x: 0.72, y: 0.58, r: 42, label: "回流扰动" },
            { x: 0.64, y: 0.62, r: 34, label: "观测空洞" }
          ];
          for (const [index, zone] of zones.entries()) {
            const x = zone.x * width;
            const y = zone.y * height;
            const pulse = Math.sin(t * 0.006 + index * 1.7 + hour * 0.12) * 8;
            ctx.strokeStyle = index === 0 ? "rgba(255, 141, 114, 0.7)" : "rgba(247, 201, 108, 0.58)";
            ctx.fillStyle = index === 0 ? "rgba(255, 141, 114, 0.12)" : "rgba(247, 201, 108, 0.1)";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.ellipse(x, y, zone.r + pulse, (zone.r + pulse) * 0.58, 0.28, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.setLineDash([5, 6]);
            ctx.beginPath();
            ctx.ellipse(x + 12, y + 10, zone.r * 1.45 + pulse, zone.r * 0.86 + pulse, 0.28, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            drawLabel(x + zone.r * 0.6, y - zone.r * 0.35, zone.label, "left");
          }
          ctx.restore();
        }
    
        function drawParticles(t) {
          ctx.save();
          ctx.lineWidth = schemeIndex === 0 ? 1.25 : 1.55;
          ctx.lineCap = "round";
          for (const p of particles) {
            const v = vectorAt(p.x, p.y, t);
            const mag = Math.hypot(v.vx, v.vy);
            const color = colorFor(Math.min(1.5, mag));
            const oldX = p.x;
            const oldY = p.y;
            const stepX = clamp(v.vx * p.speed * 6.2, -8, 8);
            const stepY = clamp(v.vy * p.speed * 6.2, -8, 8);
            p.x += stepX;
            p.y += stepY;
            if (schemeIndex === 1) {
              p.x += Math.sin((p.y + t) * 0.012) * 0.16;
              p.y += Math.cos((p.x - t) * 0.011) * 0.12;
            }
            p.age += 1;
            if (p.x < 0 || p.x > width || p.y < 0 || p.y > height || p.age > 150) {
              p.x = width * (0.22 + Math.random() * 0.78);
              p.y = Math.random() * height;
              p.age = 0;
            }
            ctx.strokeStyle = color;
            ctx.shadowColor = color;
            ctx.shadowBlur = layer === "speed" ? 5 : 0;
            ctx.globalAlpha = layer === "speed" ? (schemeIndex === 0 ? 0.42 : 0.5) : (schemeIndex === 0 ? 0.42 : 0.58);
            ctx.beginPath();
            ctx.fillStyle = color;
            ctx.arc(p.x, p.y, layer === "speed" ? 1.8 : 1.35, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
    
        function drawStations(t) {
          const stations = [
            [0.55, 0.48, "A01"], [0.84, 0.36, "HFR"], [0.64, 0.62, "GL7"],
            [0.56, 0.38, "M05"], [0.3, 0.52, "SST"]
          ];
          ctx.save();
          for (const [px, py, label] of stations) {
            const x = px * width;
            const y = py * height;
            const pulse = 6 + Math.sin(t * 0.04 + x) * 3;
            ctx.strokeStyle = "rgba(51, 214, 229, 0.35)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(x, y, 16 + pulse, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = "#edfaff";
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "rgba(5, 24, 37, 0.78)";
            ctx.strokeStyle = "rgba(142, 214, 229, 0.28)";
            ctx.beginPath();
            ctx.roundRect(x + 9, y - 15, 38, 22, 5);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#9fc2cb";
            ctx.font = "11px Microsoft YaHei, sans-serif";
            ctx.fillText(label, x + 16, y);
          }
          ctx.restore();
        }
    
        function render(t) {
          ctx.clearRect(0, 0, width, height);
          drawHeat(t);
          drawLand();
          drawSchemeOverlay(t);
          drawFlowStreamlines(t);
          drawTemperatureDynamics(t);
          drawRiskDynamics(t);
          drawParticles(t);
          drawVelocityArrows(t);
          drawStations(t);
          animationFrameId = requestAnimationFrame(render);
        }
    
        function setLayer(nextLayer) {
          layer = nextLayer;
          const meta = layerMeta[layer];
          legendTitle.textContent = meta.title;
          legendScale.className = `scale ${meta.scaleClass}`.trim();
          legendRange.innerHTML = meta.range.map((item) => `<span>${item}</span>`).join("");
          layerButtons.forEach((item) => item.classList.toggle("active", item.dataset.layer === layer));
        }
    
        function updateScheme() {
          const scheme = schemes[schemeIndex];
          const tide = Math.sin(hour / 12);
          const score = Math.round(scheme.score - hour * (schemeIndex === 0 ? 0.16 : 0.08) + tide * 1.4);
          schemeType.textContent = `预测方案 ${schemeIndex + 1}/2`;
          schemeName.textContent = scheme.name;
          schemeDesc.textContent = scheme.desc;
          modelChip.textContent = scheme.chip;
          scoreEl.textContent = `${score}%`;
          rmseEl.textContent = scheme.rmse;
          assimilationEl.textContent = scheme.assimilation;
          feasibilityEl.textContent = scheme.feasibility;
          windowSizeEl.textContent = scheme.window;
          scoreEl.parentElement.style.background = `conic-gradient(var(--green) 0 ${score}%, rgba(255, 255, 255, 0.08) ${score}% 100%)`;
          schemeDots.forEach((dot, index) => dot.classList.toggle("active", index === schemeIndex));
        }
    
        function updatePanels() {
          hour = Number(range.value);
          hourLabel.textContent = `T+${hour}h`;
          const stats = frameStats(performance.now ? performance.now() : 0);
          onMetricsChange?.(stats);
          const temp = 15.8 + Math.cos(hour / 16) * 0.5;
          const risk = Math.round(14 + Math.max(0, Math.sin((hour - 12) / 14)) * 31 + hour * 0.14);
          speedEl.textContent = stats.speed.toFixed(2);
          directionEl.textContent = stats.direction;
          tempEl.textContent = temp.toFixed(1);
          riskEl.textContent = risk;
          needle.style.transform = `rotate(${stats.angle + 90}deg)`;
          forecastItems.forEach((item, index) => {
            const forecastHour = Math.min(72, hour + index);
            const forecastStats = statsForHour(forecastHour);
            item.querySelector("b").textContent = `T+${forecastHour}h`;
            item.querySelector("span").textContent = `${forecastStats.speed.toFixed(2)} m/s`;
            item.classList.toggle("active", index === 0);
          });
          updateScheme();
        }
    
        function tickClock() {
          const now = new Date();
          root.querySelector("#clock").textContent = now.toLocaleTimeString("zh-CN", { hour12: false });
        }
    
        range.addEventListener("input", updatePanels);
        layerButtons.forEach((button) => {
          button.addEventListener("click", () => {
            setLayer(button.dataset.layer);
          });
        });
        schemeDots.forEach((dot) => {
          dot.addEventListener("click", () => {
            schemeIndex = Number(dot.dataset.scheme);
            updateScheme();
            seedParticles();
          });
        });
    
        play.addEventListener("click", () => {
          playing = !playing;
          playIcon.innerHTML = playing
            ? '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>'
            : '<path d="M8 5v14l11-7z"/>';
        });
    
        const playbackTimer = window.setInterval(() => {
          if (!playing) return;
          const next = (Number(range.value) + 1) % 73;
          range.value = String(next > 72 ? 0 : next);
          updatePanels();
        }, 650);
    
        const clockTimer = window.setInterval(tickClock, 1000);
        window.addEventListener("resize", resize);
        if (typeof CanvasRenderingContext2D !== "undefined" && !CanvasRenderingContext2D.prototype.roundRect) {
          CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
            this.beginPath();
            this.moveTo(x + r, y);
            this.arcTo(x + w, y, x + w, y + h, r);
            this.arcTo(x + w, y + h, x, y + h, r);
            this.arcTo(x, y + h, x, y, r);
            this.arcTo(x, y, x + w, y, r);
            this.closePath();
            return this;
          };
        }
        resize();
        range.value = String(hour);
        setLayer(layer);
        updatePanels();
        tickClock();
        animationFrameId = requestAnimationFrame(render);
    
        return () => {
          window.clearInterval(playbackTimer);
          window.clearInterval(clockTimer);
          window.removeEventListener("resize", resize);
          if (animationFrameId) window.cancelAnimationFrame(animationFrameId);
        };
  }, [data, initialHour, initialLayer, initialSchemeIndex, onMetricsChange]);

  return <div ref={rootRef} dangerouslySetInnerHTML={{ __html: DASHBOARD_MARKUP }} />;
}

const DASHBOARD_MARKUP = "<main class=\"app\">\n    <header>\n      <div class=\"brand\">\n        <div class=\"brand-mark\" aria-hidden=\"true\"></div>\n        <div>\n          <h1>海洋流场监测与预测平台</h1>\n          <div class=\"subtitle\">多源观测融合 · 潮汐同化 · 72 小时流速流向预报</div>\n        </div>\n      </div>\n      <div class=\"header-actions\">\n        <div class=\"pill\"><span class=\"dot\"></span>实时接入正常</div>\n        <div class=\"pill\">更新时间 <span id=\"clock\">--:--:--</span></div>\n        <div class=\"pill\">区域 秦皇岛渤海</div>\n      </div>\n    </header>\n\n    <section class=\"left\">\n      <div class=\"panel\">\n        <div class=\"panel-head\">\n          <h2 class=\"panel-title\">关键水动力指标</h2>\n          <span class=\"panel-note\">近 10 分钟</span>\n        </div>\n        <div class=\"metrics\">\n          <div class=\"metric\">\n            <span>平均流速</span>\n            <strong id=\"speed\">0.79</strong>\n            <small>m/s +0.04</small>\n          </div>\n          <div class=\"metric\">\n            <span>主导流向</span>\n            <strong id=\"direction\">NE</strong>\n            <small>42°</small>\n          </div>\n          <div class=\"metric\">\n            <span>表层水温</span>\n            <strong id=\"temp\">16.2</strong>\n            <small>°C 稳定</small>\n          </div>\n          <div class=\"metric\">\n            <span>异常指数</span>\n            <strong id=\"risk\">18</strong>\n            <small>低风险</small>\n          </div>\n        </div>\n      </div>\n\n      <div class=\"panel\" style=\"flex:1;\">\n        <div class=\"panel-head\">\n          <h2 class=\"panel-title\">观测站状态</h2>\n          <span class=\"panel-note\">7 个站点</span>\n        </div>\n        <div class=\"stations\">\n          <div class=\"station\">\n            <div class=\"station-icon\">B1</div>\n            <div><b>秦皇岛外海浮标 A01</b><span>ADCP · 42m · 延迟 18s</span></div>\n            <span class=\"badge\">在线</span>\n          </div>\n          <div class=\"station\">\n            <div class=\"station-icon\">R2</div>\n            <div><b>山海关雷达岸站 HFR-2</b><span>径向流 · 覆盖 58km</span></div>\n            <span class=\"badge\">在线</span>\n          </div>\n          <div class=\"station\">\n            <div class=\"station-icon\">G3</div>\n            <div><b>渤海滑翔机 GL-07</b><span>剖面回传 · 15 分钟</span></div>\n            <span class=\"badge warn\">校准</span>\n          </div>\n          <div class=\"station\">\n            <div class=\"station-icon\">S4</div>\n            <div><b>卫星反演 SST</b><span>云量 18% · 1km 网格</span></div>\n            <span class=\"badge\">在线</span>\n          </div>\n          <div class=\"station\">\n            <div class=\"station-icon\">T5</div>\n            <div><b>秦皇岛港潮位站 M05</b><span>余水位 +0.11m</span></div>\n            <span class=\"badge\">在线</span>\n          </div>\n        </div>\n      </div>\n    </section>\n\n    <section class=\"panel map-panel\" aria-label=\"海洋流场地图\">\n      <canvas id=\"flowCanvas\"></canvas>\n      <div class=\"map-overlay\"></div>\n      <div class=\"map-topbar\">\n        <div class=\"coordinate glass\">\n          <strong id=\"areaName\">秦皇岛渤海观测网</strong>\n          显示映射秦皇岛渤海 · 流场基准 10×10×100 u/v 数据集\n        </div>\n        <div class=\"layers glass\">\n          <button class=\"layer-btn active\" data-layer=\"speed\">流速</button>\n          <button class=\"layer-btn\" data-layer=\"temp\">温度</button>\n          <button class=\"layer-btn\" data-layer=\"risk\">异常</button>\n        </div>\n      </div>\n      <div class=\"legend glass\">\n        <div class=\"panel-title\" id=\"legendTitle\">流速色标 m/s</div>\n        <div class=\"scale\" id=\"legendScale\"></div>\n        <div class=\"legend-row\" id=\"legendRange\"><span>0.1</span><span>0.5</span><span>0.9</span><span>1.3+</span></div>\n      </div>\n    </section>\n\n    <section class=\"right\">\n      <div class=\"panel\">\n        <div class=\"panel-head\">\n          <h2 class=\"panel-title\">预测模型可信度</h2>\n          <span class=\"panel-note\" id=\"schemeType\">预测方案 1/2</span>\n        </div>\n        <div class=\"model-card\">\n          <div class=\"scheme-head\">\n            <b class=\"scheme-name\" id=\"schemeName\">FVCOM + LSTM</b>\n            <div class=\"scheme-desc\" id=\"schemeDesc\">物理海洋模型叠加时序网络，适合稳定潮汐背景下的快速预报。</div>\n          </div>\n          <div class=\"score-ring\"><strong id=\"score\">86%</strong></div>\n          <div class=\"model-chip\" id=\"modelChip\">基准方案：响应快，复杂扰动下可行度略低</div>\n          <div class=\"model-stats\">\n            <div><b id=\"rmse\">0.12</b><span>RMSE m/s</span></div>\n            <div><b id=\"assimilation\">91%</b><span>同化率</span></div>\n            <div><b id=\"feasibility\">88%</b><span>可行度</span></div>\n            <div><b id=\"windowSize\">6h</b><span>滚动窗</span></div>\n          </div>\n          <div class=\"scheme-dots\" aria-label=\"预测方案切换\">\n            <button class=\"scheme-dot active\" data-scheme=\"0\" title=\"FVCOM + LSTM\" aria-label=\"FVCOM + LSTM\"></button>\n            <button class=\"scheme-dot\" data-scheme=\"1\" title=\"FVCOM + 条件扩散模型（CDM）\" aria-label=\"FVCOM + 条件扩散模型（CDM）\"></button>\n          </div>\n        </div>\n      </div>\n\n      <div class=\"panel\" style=\"flex:1;\">\n        <div class=\"panel-head\">\n          <h2 class=\"panel-title\">预警研判</h2>\n          <span class=\"panel-note\">自动识别</span>\n        </div>\n        <div class=\"alerts\">\n          <div class=\"alert danger\">\n            <b>渤海强流带北抬</b>\n            <span>未来 18 小时主轴向秦皇岛近岸北抬约 9km，局部最大流速预计达 1.18m/s。</span>\n          </div>\n          <div class=\"alert\">\n            <b>港外回流增强</b>\n            <span>落潮后 3 小时秦皇岛港外侧出现逆向回流，建议关注漂浮物输运路径。</span>\n          </div>\n          <div class=\"alert\">\n            <b>观测空洞提醒</b>\n            <span>GL-07 剖面站校准期间，底层流速不确定性上升 5%，条件扩散结果已纳入修正。</span>\n          </div>\n        </div>\n      </div>\n    </section>\n\n    <section class=\"bottom\">\n      <div class=\"panel control\">\n        <button class=\"icon-button\" id=\"play\" title=\"播放或暂停预测动画\" aria-label=\"播放或暂停预测动画\">\n          <svg id=\"playIcon\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M8 5v14l11-7z\"/></svg>\n        </button>\n        <div class=\"timeline\">\n          <div class=\"timeline-label\">\n            <span>预测步长</span>\n            <strong id=\"hourLabel\">T+12h</strong>\n          </div>\n          <input id=\"hourRange\" type=\"range\" min=\"0\" max=\"72\" value=\"12\" step=\"1\" aria-label=\"预测步长\" />\n        </div>\n      </div>\n\n      <div class=\"panel forecast\" id=\"forecastList\">\n        <div class=\"forecast-item\"><b>T+12h</b><span>-- m/s</span></div>\n        <div class=\"forecast-item\"><b>T+13h</b><span>-- m/s</span></div>\n        <div class=\"forecast-item\"><b>T+14h</b><span>-- m/s</span></div>\n        <div class=\"forecast-item\"><b>T+15h</b><span>-- m/s</span></div>\n        <div class=\"forecast-item\"><b>T+16h</b><span>-- m/s</span></div>\n        <div class=\"forecast-item\"><b>T+17h</b><span>-- m/s</span></div>\n      </div>\n\n      <div class=\"panel windrose\">\n        <div class=\"compass\" aria-label=\"主导流向罗盘\">\n          <div class=\"needle\" id=\"needle\"></div>\n        </div>\n      </div>\n    </section>\n  </main>";
