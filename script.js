const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

// --- Game Constants ---
const SCREEN_WIDTH = canvas.width;
const SCREEN_HEIGHT = canvas.height;

// Paddle
const PADDLE_HEIGHT = 12; // Slightly thicker
const PADDLE_WIDTH_BASE = 80;

// Ball (Half Speed Request)
const BALL_RADIUS = 5;
const BALL_SPEED_BASE = 4; // Reduced from ~original which was implicitly faster in loop
const MAX_SPEED = 8; // Cap speed

// Bricks
const BRICK_ROW_COUNT = 6;
const BRICK_COLUMN_COUNT = 8;
const BRICK_PADDING = 8;
const BRICK_OFFSET_TOP = -50; 
const BRICK_OFFSET_LEFT = 35;
const BRICK_WIDTH = (SCREEN_WIDTH - BRICK_OFFSET_LEFT * 2 - BRICK_PADDING * (BRICK_COLUMN_COUNT - 1)) / BRICK_COLUMN_COUNT;
const BRICK_HEIGHT = 20;

// Scroll
const SCROLL_SPEED_BASE = 0.1; // Slower scroll to match slower ball
const SCROLL_ACCELERATION = 0.00005;
const DANGER_ZONE_Y = SCREEN_HEIGHT - 120;

// Giant Bricks
const GIANT_BRICK_CHANCE = 0.05;

// Power-ups
const POWERUP_SIZE = 15;
const POWERUP_SPEED = 1.5; 
const DROP_CHANCE = 0.4; // Increased to 40% (more than double)
const TYPE_ENLARGE = 0;
const TYPE_MULTIBALL = 1;
const TYPE_EXPLOSION = 2;

// Cyberpunk Colors
const COLOR_BG = "#050510";
const COLOR_PADDLE = "#00f3ff"; // Cyan Neon
const COLOR_BALL = "#ff0099"; // Magenta Neon
const COLOR_PIERCING = "#ffe600"; // Yellow Neon
const COLORS = [
    "#00f3ff", // Cyan (Normal)
    "#00ff66", // Green Neon (Enlarge)
    "#2121ff", // Blue Neon (Multiball)
    "#ff2a2a", // Red Neon (Explosion)
    "#ffe600"  // Gold
];

// --- Global State ---
let balls = [];
let bricks = [];
let particles = [];
let powerUps = [];
let paddle = { x: (SCREEN_WIDTH - PADDLE_WIDTH_BASE) / 2, width: PADDLE_WIDTH_BASE, type: "normal" };

let score = 0;
let lives = 3;
let isGameRunning = false;
let scrollSpeed = SCROLL_SPEED_BASE;

// Juice
let shakeDuration = 0;
let hitStopDuration = 0;

// Input
let rightPressed = false;
let leftPressed = false;


// --- Audio System (Web Audio API) ---
const AudioContext = window.AudioContext || window.webkitAudioContext;
const audioCtx = new AudioContext();

function playSound(type) {
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    const now = audioCtx.currentTime;
    
    if (type === 'hit_paddle') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, now);
        osc.frequency.exponentialRampToValueAtTime(800, now + 0.1);
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
    } else if (type === 'hit_brick') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(400, now);
        osc.frequency.linearRampToValueAtTime(300, now + 0.05);
        gainNode.gain.setValueAtTime(0.2, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
        osc.start(now);
        osc.stop(now + 0.05);
    } else if (type === 'destroy_brick') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(50, now + 0.2);
        gainNode.gain.setValueAtTime(0.3, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
    } else if (type === 'powerup') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(400, now);
        osc.frequency.linearRampToValueAtTime(1200, now + 0.2);
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
    } else if (type === 'hit_metal') {
        const osc1 = audioCtx.createOscillator();
        const osc2 = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        osc1.connect(gainNode);
        osc2.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        // Metallic Ping (Two frequencies slightly detuned)
        osc1.type = 'square';
        osc2.type = 'square';
        osc1.frequency.setValueAtTime(1200, now);
        osc2.frequency.setValueAtTime(800, now);
        
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.15); // Quick decay
        
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.15);
        osc2.stop(now + 0.15);
    } else if (type === 'gameover') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.linearRampToValueAtTime(50, now + 1.0);
        gainNode.gain.setValueAtTime(0.5, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 1.0);
        osc.start(now);
        osc.stop(now + 1.0);
    }
}

// Classes
class Ball {
    constructor(x, y, dx, dy) {
        this.x = x;
        this.y = y;
        this.dx = dx;
        this.dy = dy;
        this.isPiercing = false;
        this.trail = []; 
    }
}

class Brick {
    constructor(x, y, cols, rows) {
        this.cols = cols;
        this.rows = rows;
        this.x = x;
        this.y = y;
        this.w = cols * BRICK_WIDTH + (cols - 1) * BRICK_PADDING;
        this.h = rows * BRICK_HEIGHT + (rows - 1) * BRICK_PADDING;
        this.hp = cols * rows; 
        this.maxHp = this.hp;
        this.status = 1;
        this.type = "normal"; 
    }
}

class PowerUp {
    constructor(x, y, type) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.dy = POWERUP_SPEED;
    }
}

// Events
document.addEventListener("keydown", keyDownHandler, false);
document.addEventListener("keyup", keyUpHandler, false);
document.addEventListener("mousemove", mouseMoveHandler, false);
document.addEventListener("click", startGameHandler, false);
document.addEventListener("keydown", startGameKeyHandler, false);

function keyDownHandler(e) {
    if (e.key === "Right" || e.key === "ArrowRight") rightPressed = true;
    else if (e.key === "Left" || e.key === "ArrowLeft") leftPressed = true;
}

function keyUpHandler(e) {
    if (e.key === "Right" || e.key === "ArrowRight") rightPressed = false;
    else if (e.key === "Left" || e.key === "ArrowLeft") leftPressed = false;
}

function mouseMoveHandler(e) {
    const rect = canvas.getBoundingClientRect();
    const relativeX = e.clientX - rect.left;
    if (relativeX > 0 && relativeX < SCREEN_WIDTH) {
        paddle.x = relativeX - paddle.width / 2;
    }
}

function startGameHandler(e) { if (!isGameRunning) { isGameRunning = true; audioCtx.resume(); loop(); } }
function startGameKeyHandler(e) { if (e.code === "Space" && !isGameRunning) { isGameRunning = true; audioCtx.resume(); loop(); } }

function initGame() {
    isGameRunning = false;
    score = 0;
    lives = 3;
    scrollSpeed = SCROLL_SPEED_BASE;
    balls = [new Ball(SCREEN_WIDTH / 2, SCREEN_HEIGHT - 30, BALL_SPEED_BASE * 0.707, -BALL_SPEED_BASE * 0.707)];
    paddle = { x: (SCREEN_WIDTH - PADDLE_WIDTH_BASE) / 2, width: PADDLE_WIDTH_BASE, type: "normal" };
    bricks = [];
    powerUps = [];
    particles = [];
    
    for (let r = 0; r < BRICK_ROW_COUNT; r++) {
        spawnRow(BRICK_OFFSET_TOP + r * (BRICK_HEIGHT + BRICK_PADDING));
    }
}

function spawnRow(yPos) {
    let occupied = new Array(BRICK_COLUMN_COUNT).fill(false);
    for (let c = 0; c < BRICK_COLUMN_COUNT; c++) {
        if (occupied[c]) continue;
        let w = 1;
        let h = 1;
        if (Math.random() < GIANT_BRICK_CHANCE) {
            let maxW = Math.min(3, BRICK_COLUMN_COUNT - c); 
            if (maxW >= 2) {
                w = Math.floor(Math.random() * (maxW - 1)) + 2;
                h = w; 
            }
        }
        let bx = BRICK_OFFSET_LEFT + c * (BRICK_WIDTH + BRICK_PADDING);
        let brick = new Brick(bx, yPos, w, h);
        
        // --- Overlap Check ---
        // If this new brick overlaps with any EXISTING brick, remove the existing brick ("crush" it).
        // This ensures giant bricks don't visually overlap weirdly.
        for (let i = bricks.length - 1; i >= 0; i--) {
            let b = bricks[i];
            if (b.status === 1) {
                // AABB Check
                if (brick.x < b.x + b.w && 
                    brick.x + brick.w > b.x && 
                    brick.y < b.y + b.h && 
                    brick.y + brick.h > b.y) {
                    b.status = 0; // Remove overlapped brick
                }
            }
        }
        
        if (w === 1 && Math.random() < 0.1) {
            brick.type = "explosive";
            brick.hp = 1;
        }
        bricks.push(brick);
        for(let i=0; i<w; i++) occupied[c+i] = true;
    }
    // Final cleanup of dead bricks
    bricks = bricks.filter(b => b.status === 1);
}

function updateScroll() {
    scrollSpeed += SCROLL_ACCELERATION;
    let lowestY = 0;
    for (let b of bricks) {
        b.y += scrollSpeed;
        if (b.y + b.h > lowestY) lowestY = b.y + b.h;
        if (b.y + b.h > SCREEN_HEIGHT - PADDLE_HEIGHT - 10) {
            gameOver();
            return;
        }
    }
    let minY = SCREEN_HEIGHT;
    for(let b of bricks) if(b.y < minY) minY = b.y;
    if (minY > BRICK_OFFSET_TOP + BRICK_HEIGHT + BRICK_PADDING) {
       spawnRow(BRICK_OFFSET_TOP);
    }
}

function spawnPowerUp(x, y) {
    if (Math.random() > DROP_CHANCE) return;
    const r = Math.random();
    let type = TYPE_ENLARGE;
    if (r < 0.33) type = TYPE_MULTIBALL;
    else if (r < 0.66) type = TYPE_EXPLOSION;
    powerUps.push(new PowerUp(x, y, type));
}


function explodeSurroundings(sourceBrick) {
    const rangeX = BRICK_WIDTH * 1.5;
    const rangeY = BRICK_HEIGHT * 1.5;
    const cx = sourceBrick.x + sourceBrick.w / 2;
    const cy = sourceBrick.y + sourceBrick.h / 2;
    
    for(let b of bricks) {
        if(b === sourceBrick || b.status === 0) continue;
        const bCx = b.x + b.w / 2;
        const bCy = b.y + b.h / 2;
        
        // Check if center is within 1 brick distance
        if (Math.abs(cx - bCx) < rangeX && Math.abs(cy - bCy) < rangeY) {
            b.hp = 0;
            b.status = 0;
            score += 10;
            spawnParticles(b.x + b.w/2, b.y + b.h/2, "#F00");
        }
    }
    triggerShake(10);
    triggerHitStop(5);
    score += 50;
    playSound('destroy_brick');
}

function activatePowerUp(type) {
    score += 50;
    playSound('powerup');
    triggerShake(5);
    
    if (type === TYPE_ENLARGE) {
        paddle.width = PADDLE_WIDTH_BASE * 1.5;
        setTimeout(() => paddle.width = PADDLE_WIDTH_BASE, 10000);
    } else if (type === TYPE_MULTIBALL) {
        let newBalls = [];
        for(let b of balls) {
            newBalls.push(new Ball(b.x, b.y, b.dx, -b.dy)); 
            newBalls.push(new Ball(b.x, b.y, -b.dx, b.dy));
        }
        if (balls.length < 50) balls = balls.concat(newBalls);
    } else if (type === TYPE_EXPLOSION) {
        triggerShake(20);
        triggerHitStop(10);
        let count = 0;
        for(let b of bricks) {
            // Nuke visible bricks
            if(b.y > 0 && b.y < SCREEN_HEIGHT) {
                b.hp = 0;
                b.status = 0;
                score += b.cols * b.rows;
                spawnParticles(b.x + b.w/2, b.y + b.h/2, "#FFF");
                count++;
                if(count > 10) break; // Don't wipe everything instantly, maybe just a cluster? 
                // Specs said "Explosion" - let's make it wipe a good chunk.
            }
        }
    }
}

function collisionDetection() {
    for (let ball of balls) {
        for (let b of bricks) {
            if (b.status === 1) {
                if (ball.x > b.x && ball.x < b.x + b.w && 
                    ball.y > b.y && ball.y < b.y + b.h) {
                    
                    if (!ball.isPiercing) {
                        ball.dy = -ball.dy;
                    }
                    
                    b.hp--;
                    triggerShake(4);
                    triggerHitStop(3); // Reduced Stop for smoother flow

                    if (b.hp <= 0) {
                        b.status = 0;
                        score += b.cols * b.rows * 10;
                        playSound('destroy_brick');
                        spawnParticles(ball.x, ball.y, b.type === "explosive" ? "#F00" : COLORS[0]);
                        spawnPowerUp(b.x + b.w/2, b.y + b.h/2);
                        if (b.type === "explosive") explodeSurroundings(b);
                    } else {
                        if (b.hp > 1) playSound('hit_metal'); // White block sound
                        else playSound('hit_brick');
                        spawnParticles(ball.x, ball.y, "#888"); // Spark
                    }
                }
            }
        }
    }
    bricks = bricks.filter(b => b.status === 1);
}

function updatePowerUps() {
    for (let i = powerUps.length - 1; i >= 0; i--) {
        let p = powerUps[i];
        p.y += p.dy;
        if (p.x > paddle.x && p.x < paddle.x + paddle.width && 
            p.y > SCREEN_HEIGHT - PADDLE_HEIGHT - POWERUP_SIZE && p.y < SCREEN_HEIGHT) {
            activatePowerUp(p.type);
            powerUps.splice(i, 1);
        } else if (p.y > SCREEN_HEIGHT) {
             powerUps.splice(i, 1);
        }
    }
}

function triggerShake(frames) { shakeDuration = frames; }
function triggerHitStop(frames) { hitStopDuration = frames; }
function spawnParticles(x, y, color) {
    for(let i=0; i<6; i++) {
        particles.push({
            x: x, y: y,
            dx: (Math.random() - 0.5) * 4, // Slower particles
            dy: (Math.random() - 0.5) * 4,
            life: 20 + Math.random() * 10,
            color: color
        });
    }
}

function draw() {
    // Cyberpunk BG Clear
    ctx.fillStyle = "rgba(5, 5, 16, 0.4)"; // Trail effect
    ctx.fillRect(0,0, SCREEN_WIDTH, SCREEN_HEIGHT);
    
    // Grid Lines (Cyberpunk)
    ctx.strokeStyle = "rgba(0, 243, 255, 0.1)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for(let i=0; i<SCREEN_WIDTH; i+=40) { ctx.moveTo(i, 0); ctx.lineTo(i, SCREEN_HEIGHT); }
    for(let i=0; i<SCREEN_HEIGHT; i+=40) { ctx.moveTo(0, i); ctx.lineTo(SCREEN_WIDTH, i); }
    ctx.stroke();



    // Dynamic warning
    let maxBrickY = 0;
    for(let b of bricks) if(b.y + b.h > maxBrickY) maxBrickY = b.y + b.h;
    if (maxBrickY > DANGER_ZONE_Y) {
         let alpha = (Math.sin(Date.now() / 100) + 1) / 4;
         ctx.fillStyle = `rgba(255, 0, 0, ${alpha})`;
         ctx.fillRect(0,0, SCREEN_WIDTH, SCREEN_HEIGHT);
    }
    
    // Bricks
    ctx.shadowBlur = 10;
    for (let b of bricks) {
        ctx.beginPath();
        ctx.rect(b.x, b.y, b.w, b.h);
        if (b.type === "explosive") { ctx.fillStyle = COLORS[3]; ctx.shadowColor = COLORS[3]; }
        else if (b. hp > 1) { ctx.fillStyle = "#fff"; ctx.shadowColor = "#fff"; } // White for heavy
        else { ctx.fillStyle = COLORS[0]; ctx.shadowColor = COLORS[0]; }
        ctx.fill();
        ctx.closePath();
    }

    // Powerups
    for (let p of powerUps) {
        ctx.beginPath();
        ctx.rect(p.x - 6, p.y - 6, 12, 12); // Square chips
        ctx.fillStyle = COLORS[p.type + 1];
        ctx.shadowColor = ctx.fillStyle;
        ctx.fill();
        ctx.closePath();
    }

    // Paddle
    ctx.shadowColor = COLOR_PADDLE;
    ctx.fillStyle = COLOR_PADDLE;
    ctx.fillRect(paddle.x, SCREEN_HEIGHT - PADDLE_HEIGHT, paddle.width, PADDLE_HEIGHT);

    // Balls
    for (let ball of balls) {
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI*2);
        let color = ball.isPiercing ? COLOR_PIERCING : COLOR_BALL;
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.fill();
        ctx.closePath();
    }
    ctx.shadowBlur = 0; // Reset
    
    // Particles
    for (let p of particles) {
        ctx.globalAlpha = p.life / 30;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 3, 3);
        ctx.globalAlpha = 1.0;
        p.x += p.dx;
        p.y += p.dy;
        p.life--;
    }
    particles = particles.filter(p => p.life > 0);

    // Draw Bar Background
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(0, 5, 20, 0.9)"; // Darker, opaque-ish background for UI
    ctx.fillRect(0, 0, SCREEN_WIDTH, 40); 
    ctx.strokeStyle = "#00f3ff";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 40);
    ctx.lineTo(SCREEN_WIDTH, 40);
    ctx.stroke();

    ctx.fillStyle = "#FFF";
    ctx.font = "20px Orbitron";
    ctx.textAlign = "left";
    ctx.fillText("SCORE: " + score, 20, 28); 
    ctx.textAlign = "right";
    ctx.fillText("LIVES: " + lives, SCREEN_WIDTH - 20, 28);
}

function gameOver() {
    isGameRunning = false;
    playSound('gameover');
    
    // Draw Game Over Screen ON TOP
    // Cyberpunk Overlay
    ctx.fillStyle = "rgba(10, 0, 0, 0.9)"; // Dark red/black tint
    ctx.fillRect(0,0, SCREEN_WIDTH, SCREEN_HEIGHT);
    
    // Window Box
    const boxW = 400;
    const boxH = 200;
    const boxX = (SCREEN_WIDTH - boxW) / 2;
    const boxY = (SCREEN_HEIGHT - boxH) / 2;
    
    ctx.fillStyle = "#000";
    ctx.strokeStyle = "#f00";
    ctx.lineWidth = 4;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeRect(boxX, boxY, boxW, boxH);
    
    // Text
    ctx.fillStyle = "#FF0000";
    ctx.font = "40px Orbitron";
    ctx.textAlign = "center";
    ctx.shadowColor = "#f00";
    ctx.shadowBlur = 20;
    ctx.fillText("SYSTEM FAILURE", SCREEN_WIDTH/2, boxY + 60);
    
    ctx.fillStyle = "#fff";
    ctx.font = "20px Orbitron";
    ctx.shadowBlur = 0;
    ctx.fillText("Score: " + score, SCREEN_WIDTH/2, boxY + 110);
    
    ctx.fillStyle = "#0ff";
    ctx.fillText("Click to Reboot", SCREEN_WIDTH/2, boxY + 160);

    // Wait for click to restart
    canvas.onclick = () => {
        canvas.onclick = null; // Clean up
        initGame();
        loop();
    };
}

function loop() {
    if (!isGameRunning) return;

    if (hitStopDuration > 0) {
        hitStopDuration--;
        requestAnimationFrame(loop);
        return;
    }

    ctx.save();
    if (shakeDuration > 0) {
        ctx.translate((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5);
        shakeDuration--;
    }

    updateScroll();
    if (!isGameRunning) { ctx.restore(); return; } // Stop if game over triggered

    // Paddle Movement (Keyboard)
    if (rightPressed && paddle.x < SCREEN_WIDTH - paddle.width) {
        paddle.x += 7;
    }
    else if (leftPressed && paddle.x > 0) {
        paddle.x -= 7;
    }

    updatePowerUps();
    
    for (let i = balls.length - 1; i >= 0; i--) {
        let ball = balls[i];
        ball.x += ball.dx;
        ball.y += ball.dy;

        // Walls
        if (ball.x + ball.dx > SCREEN_WIDTH - BALL_RADIUS || ball.x + ball.dx < BALL_RADIUS) {
            ball.dx = -ball.dx;
            playSound('hit_brick'); 
        }
        if (ball.y < BALL_RADIUS) {
            ball.dy = Math.abs(ball.dy); // Force down
            // Add slight randomness to X to prevent vertical loops
            ball.dx += (Math.random() - 0.5) * 2;
            // Prevent Stuck
            if (Math.abs(ball.dx) < 0.5) {
                ball.dx = ball.dx > 0 ? 0.5 : -0.5;
            }
            ball.y = BALL_RADIUS; // Clamp position
        } else if (ball.y > SCREEN_HEIGHT) {
            balls.splice(i, 1);
        }
        
        if (ball.y > SCREEN_HEIGHT - PADDLE_HEIGHT - BALL_RADIUS - 5 && 
            ball.x > paddle.x && ball.x < paddle.x + paddle.width) {
            
            let hitPoint = (ball.x - (paddle.x + paddle.width/2)) / (paddle.width/2);
            playSound('hit_paddle');
            
            if (Math.abs(hitPoint) > 0.8) {
                ball.isPiercing = true;
                ball.dx *= 1.3; ball.dy *= 1.3;
                spawnParticles(ball.x, ball.y, COLOR_PIERCING);
                triggerShake(10);
            } else {
                ball.isPiercing = false;
                let speed = Math.sqrt(ball.dx*ball.dx + ball.dy*ball.dy);
                if (speed > MAX_SPEED) speed = MAX_SPEED; 
                else if (speed < BALL_SPEED_BASE) speed = BALL_SPEED_BASE;
                
                let angle = hitPoint * (Math.PI / 3);
                ball.dx = speed * Math.sin(angle);
                ball.dy = -Math.abs(speed * Math.cos(angle));
                triggerShake(2);
            }
        }
    }
    
    if (balls.length === 0) {
        lives--;
        if (lives <= 0) {
             gameOver();
             ctx.restore();
             return; // Stop immediately
        } else {
            balls.push(new Ball(SCREEN_WIDTH/2, SCREEN_HEIGHT-30, BALL_SPEED_BASE*0.707, -BALL_SPEED_BASE*0.707));
            setTimeout(() => { 
                 // Actually just keep running but show visual aid?
                 // For now continuous flow
            }, 1000);
        }
    }

    collisionDetection();
    draw();
    ctx.restore();

    requestAnimationFrame(loop);
}

function initialDraw() {
    ctx.fillStyle = "#000";
    ctx.fillRect(0,0, SCREEN_WIDTH, SCREEN_HEIGHT);
    ctx.fillStyle = "#0ff";
    ctx.shadowColor = "#0ff";
    ctx.shadowBlur = 20;
    ctx.textAlign = "center";
    ctx.font = "30px Orbitron";
    ctx.fillText("NEON BREAKER", SCREEN_WIDTH/2, SCREEN_HEIGHT/2 - 20);
    ctx.font = "16px Orbitron";
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff";
    ctx.fillText("INITIALIZE SYSTEM...", SCREEN_WIDTH/2, SCREEN_HEIGHT/2 + 20);
}

initGame();
initialDraw();

