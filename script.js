const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const FACEMESH_TESSELATION = window.FACEMESH_TESSELATION || [];

let W = window.innerWidth;
let H = window.innerHeight;

canvas.width = W;
canvas.height = H;

// =========================
// GLOBALS
// =========================

let particles = [];
let smoothLandmarks = [];
let handLandmarks = [];

let isPinching = false;

let prevFingerX = null;
let prevFingerY = null;

let swipeVX = 0;
let swipeVY = 0;

let palmOpen = false;
let fistClosed = false;
let twoFingerMode = false;

let handRotation = 0;
let handDepth = 0;

let gesture = "none";

// yüz pozisyonu
const faceOffsetX = -450;
const faceOffsetY = -180;

// =========================
// RESIZE
// =========================

window.addEventListener("resize", () => {
    W = window.innerWidth;
    H = window.innerHeight;

    canvas.width = W;
    canvas.height = H;
});

// =========================
// HAND RESULTS
// =========================

function onHandResults(results) {

    handLandmarks = [];

    isPinching = false;
    palmOpen = false;
    fistClosed = false;
    twoFingerMode = false;

    if (!results.multiHandLandmarks) return;

    for (const landmarks of results.multiHandLandmarks) {

        const smoothHand = [];

        landmarks.forEach((p) => {

            smoothHand.push({
                x: (1 - p.x) * W,
                y: p.y * H,
                z: p.z
            });

        });

        handLandmarks.push(smoothHand);

        // =========================
        // PINCH DETECTION
        // =========================

        const thumbTip = smoothHand[4];
        const indexTip = smoothHand[8];

        const dx = thumbTip.x - indexTip.x;
        const dy = thumbTip.y - indexTip.y;

        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < 40) {
            isPinching = true;
        }

        // =========================
        // HAND DEPTH
        // =========================

        handDepth = Math.abs(indexTip.z);

        // =========================
        // FINGER STATES
        // =========================

        const tipIds = [8, 12, 16, 20];

        let extended = 0;

        for (const id of tipIds) {

            if (smoothHand[id].y < smoothHand[id - 2].y) {
                extended++;
            }

        }

        // OPEN PALM

        palmOpen = extended >= 4;

        // FIST

        fistClosed = extended <= 1;

        // TWO FINGER

        twoFingerMode = (
            smoothHand[8].y < smoothHand[6].y &&
            smoothHand[12].y < smoothHand[10].y &&
            smoothHand[16].y > smoothHand[14].y &&
            smoothHand[20].y > smoothHand[18].y
        );

        // =========================
        // HAND ROTATION
        // =========================

        const wrist = smoothHand[0];
        const middle = smoothHand[9];

        handRotation = Math.atan2(
            middle.y - wrist.y,
            middle.x - wrist.x
        );
    }
}

// =========================
// FACE RESULTS
// =========================

function onResults(results) {

    ctx.clearRect(0, 0, W, H);

    // =========================
    // CAMERA MIRROR
    // =========================

    ctx.save();

    ctx.translate(W, 0);
    ctx.scale(-1, 1);

    ctx.drawImage(results.image, 0, 0, W, H);

    ctx.restore();

    // =========================
    // VIGNETTE
    // =========================

    const grad = ctx.createRadialGradient(
        W / 2,
        H / 2,
        0,
        W / 2,
        H / 2,
        W
    );

    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.45)");

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // =========================
    // HAND DRAW
    // =========================

    ctx.lineWidth = 2;

    for (const hand of handLandmarks) {

        const connections = [
            [0,1],[1,2],[2,3],[3,4],
            [0,5],[5,6],[6,7],[7,8],
            [5,9],[9,10],[10,11],[11,12],
            [9,13],[13,14],[14,15],[15,16],
            [13,17],[17,18],[18,19],[19,20],
            [0,17]
        ];

        if (isPinching) {

            ctx.strokeStyle = "rgba(255,0,255,0.95)";
            ctx.fillStyle = "rgba(255,255,255,1)";
            ctx.shadowColor = "#ff00ff";

        } else {

            ctx.strokeStyle = "rgba(0,255,255,0.9)";
            ctx.fillStyle = "rgba(255,255,255,0.9)";
            ctx.shadowColor = "cyan";
        }

        ctx.shadowBlur = 20;

        // DRAW CONNECTIONS

        for (const [a, b] of connections) {

            const p1 = hand[a];
            const p2 = hand[b];

            ctx.beginPath();

            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);

            ctx.stroke();
        }

        // DRAW POINTS

        for (const p of hand) {

            ctx.beginPath();

            ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);

            ctx.fill();
        }

        ctx.shadowBlur = 0;
    }

    // =========================
    // FACE CHECK
    // =========================

    if (!results.multiFaceLandmarks ||
        results.multiFaceLandmarks.length === 0) {

        smoothLandmarks = [];
        return;
    }

    const landmarks = results.multiFaceLandmarks[0];

    // =========================
    // SMOOTHING
    // =========================

    landmarks.forEach((p, i) => {

        const x = (1 - p.x) * W;
        const y = p.y * H;

        if (!smoothLandmarks[i]) {

            smoothLandmarks[i] = {
                x,
                y,
                z: p.z
            };

        } else {

            smoothLandmarks[i].x += (x - smoothLandmarks[i].x) * 0.2;
            smoothLandmarks[i].y += (y - smoothLandmarks[i].y) * 0.2;
            smoothLandmarks[i].z += (p.z - smoothLandmarks[i].z) * 0.2;
        }
    });

    // =========================
    // FINGER TRACK
    // =========================

    let finger = null;
    let fingerVelocity = 0;

    if (handLandmarks.length > 0) {
        finger = handLandmarks[0][8];
    }

    if (finger) {

        if (prevFingerX !== null) {

            swipeVX = finger.x - prevFingerX;
            swipeVY = finger.y - prevFingerY;

            fingerVelocity = Math.sqrt(
                swipeVX * swipeVX +
                swipeVY * swipeVY
            );
        }

        prevFingerX = finger.x;
        prevFingerY = finger.y;

    } else {

        prevFingerX = null;
        prevFingerY = null;
    }

    // =========================
    // GESTURE MANAGER
    // =========================

    gesture = "none";

    if (isPinching) {
        gesture = "pinch";
    }
    else if (fistClosed) {
        gesture = "fist";
    }
    else if (palmOpen) {
        gesture = "palm";
    }
    else if (twoFingerMode) {
        gesture = "twofinger";
    }

    // =========================
    // FACE PARTICLES
    // =========================

    ctx.save();

    ctx.translate(faceOffsetX, faceOffsetY);

    ctx.globalCompositeOperation = "lighter";

    // =========================
    // PARTICLE CACHE
    // =========================

    if (particles.length === 0) {

        for (let i = 0; i < FACEMESH_TESSELATION.length - 2; i += 3) {

            for (let k = 0; k < 20; k++) {

                particles.push({
                    tri: i,
                    r1: Math.random(),
                    r2: Math.random()
                });
            }
        }
    }

    // =========================
    // PARTICLES LOOP
    // =========================

    for (const p of particles) {

        const i = p.tri;

        const p1 = smoothLandmarks[FACEMESH_TESSELATION[i][0]];
        const p2 = smoothLandmarks[FACEMESH_TESSELATION[i + 1][0]];
        const p3 = smoothLandmarks[FACEMESH_TESSELATION[i + 2][0]];

        if (!p1 || !p2 || !p3) continue;

        const r1 = p.r1;
        const r2 = p.r2;

        const sqrtR1 = Math.sqrt(r1);

        const x =
            (1 - sqrtR1) * p1.x +
            sqrtR1 * (1 - r2) * p2.x +
            sqrtR1 * r2 * p3.x;

        const y =
            (1 - sqrtR1) * p1.y +
            sqrtR1 * (1 - r2) * p2.y +
            sqrtR1 * r2 * p3.y;

        const z = (p1.z + p2.z + p3.z) / 3;

        const scale = 1 + z * 3;

        const particleRadius = 0.7 * scale;

        const jitter = 1.15;

        const jx = x + (r1 - 0.5) * jitter;
        const jy = y + (r2 - 0.5) * jitter;

        let finalX = jx;
        let finalY = jy;

        // =========================
        // HAND INTERACTION
        // =========================

        if (finger) {

            const adjustedFingerX = finger.x - faceOffsetX;
            const adjustedFingerY = finger.y - faceOffsetY;

            const dx = adjustedFingerX - finalX;
            const dy = adjustedFingerY - finalY;

            const dist = Math.sqrt(dx * dx + dy * dy);

            // =========================
            // REPULSION
            // =========================

            if (!isPinching) {

                const distortionRadius = 320;

                if (dist < distortionRadius) {

                    const force = (1 - dist / distortionRadius);

                    finalX -= dx * force * 3.5;
                    finalY -= dy * force * 3.5;
                }
            }

            // =========================
            // PINCH VORTEX
            // =========================

            else {

                const interactionRadius = 1200;

                if (dist < interactionRadius) {

                    const force = (1 - dist / interactionRadius);

                    const angle = Math.atan2(dy, dx);

                    finalX +=
                        Math.cos(angle + dist * 0.02) *
                        force *
                        40;

                    finalY +=
                        Math.sin(angle + dist * 0.02) *
                        force *
                        40;

                    finalX += dx * force * 2;
                    finalY += dy * force * 2;
                }
            }

            // =========================
            // HAND CLOSE ESCAPE
            // =========================

            if (handDepth > 0.08) {

                const escapeForce = handDepth * 120;

                finalX -= (dx / dist) * escapeForce;
                finalY -= (dy / dist) * escapeForce;
            }

            // =========================
            // SWIPE THROW
            // =========================

            if (fingerVelocity > 18) {

                const swipeForce = Math.min(
                    fingerVelocity / 40,
                    1
                );

                finalX += swipeVX * swipeForce * 2.5;
                finalY += swipeVY * swipeForce * 2.5;
            }

            // =========================
            // FACE FLOW
            // =========================

            if (fingerVelocity > 25) {

                const flow = fingerVelocity * 0.3;

                finalX += swipeVX * flow * 0.04;
                finalY += swipeVY * flow * 0.04;
            }
        }

        // =========================
        // OPEN PALM EXPLODE
        // =========================

        if (gesture === "palm") {

            const explodeForce = 14;

            const dx2 = finalX - W / 2;
            const dy2 = finalY - H / 2;

            const len =
                Math.sqrt(dx2 * dx2 + dy2 * dy2) + 0.01;

            finalX += (dx2 / len) * explodeForce;
            finalY += (dy2 / len) * explodeForce;
        }

        // =========================
        // FIST COLLAPSE
        // =========================

        if (gesture === "fist") {

            const collapseForce = 0.035;

            finalX += (W / 2 - finalX) * collapseForce;
            finalY += (H / 2 - finalY) * collapseForce;
        }

        // =========================
        // ROTATION
        // =========================

        if (Math.abs(handRotation) > 0.2) {

            const cx = W / 2;
            const cy = H / 2;

            const rx = finalX - cx;
            const ry = finalY - cy;

            const rot = handRotation * 0.002;

            finalX =
                cx +
                rx * Math.cos(rot) -
                ry * Math.sin(rot);

            finalY =
                cy +
                rx * Math.sin(rot) +
                ry * Math.cos(rot);
        }

        // =========================
        // GLOW BOOST
        // =========================

        let glowBoost = 1;

        if (gesture === "twofinger") {
            glowBoost = 4;
        }

        let alphaBoost = 1;

        // PINCH GLOW
        if (isPinching) {
            alphaBoost = 2.2;
        }

        // FIST → tamamen gizle
        if (gesture === "fist") {
            alphaBoost = 0;
        }

        // =========================
        // VISUALS
        // =========================

        const cx = W / 2 + faceOffsetX;
        const cy = H / 2 + faceOffsetY;

        const dx = jx - cx;
        const dy = jy - cy;

        const dist = Math.sqrt(dx * dx + dy * dy);

        const verticalFade =
            Math.max(0.2, 1 - (jy - cy) / 250);

        const maxDist = 300;

        const edgeFactor = Math.min(
            dist / maxDist,
            1
        );

        const intensity = Math.abs(z);

        const alpha =
            (
                0.07 +
                edgeFactor * 0.5 +
                intensity * 0.25
            ) *
            verticalFade *
            alphaBoost *
            glowBoost;

        // =========================
        // DRAW PARTICLE
        // =========================

        // yumrukta particle çizme
        if (gesture === "fist") {
            continue;
        }

        ctx.beginPath();

        ctx.fillStyle = `rgba(255,240,0,${alpha})`;

        ctx.arc(
            finalX,
            finalY,
            particleRadius,
            0,
            Math.PI * 2
        );

        ctx.fill();
    }

    ctx.globalCompositeOperation = "source-over";

    ctx.restore();
}

// =========================
// FACEMESH INITIALIZATION
// =========================

const faceMesh = new FaceMesh({

    locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
});

faceMesh.setOptions({

    maxNumFaces: 1,
    refineLandmarks: true,

    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.7
});

faceMesh.onResults(onResults);

// =========================
// HANDS INITIALIZATION
// =========================

const hands = new Hands({

    locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
});

hands.setOptions({

    maxNumHands: 2,
    modelComplexity: 1,

    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.7
});

hands.onResults(onHandResults);

// =========================
// CAMERA INITIALIZATION
// =========================

const camera = new Camera(video, {

    onFrame: async () => {

        await faceMesh.send({
            image: video
        });

        await hands.send({
            image: video
        });
    },

    width: 1280,
    height: 720
});

camera.start();