// --- Game State Variables ---
let gameMode = 'pvp'; // 'pvp' or 'ai'
let aiDifficulty = 'easy'; // 'easy', 'medium', 'impossible'
let player1Name = 'Player 1';
let player2Name = 'Player 2';
let player1Wins = 0;
let player2Wins = 0;
let draws = 0;

let boardState = Array(9).fill(null);
let currentPlayer = 'X'; // X starts
let isGameActive = false;
let soundEnabled = true;
let currentTheme = 'cyberpunk';
let matchHistory = [];

const WINNING_COMBOS = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], // Rows
    [0, 3, 6], [1, 4, 7], [2, 5, 8], // Columns
    [0, 4, 8], [2, 4, 6]             // Diagonals
];

// --- Audio Synthesizer via Web Audio API ---
const AudioPlayer = {
    ctx: null,
    init() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
    },
    playClick(isX) {
        if (!soundEnabled) return;
        this.init();
        
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        
        osc.type = 'sine';
        // X sounds higher-pitched than O
        const freq = isX ? 650 : 500;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(freq - 250, this.ctx.currentTime + 0.08);
        
        gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.08);
        
        osc.start();
        osc.stop(this.ctx.currentTime + 0.1);
    },
    playWin() {
        if (!soundEnabled) return;
        this.init();
        
        const now = this.ctx.currentTime;
        const notes = [261.63, 329.63, 392.00, 523.25]; // C4 -> E4 -> G4 -> C5
        
        notes.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now + idx * 0.08);
            
            gain.gain.setValueAtTime(0, now + idx * 0.08);
            gain.gain.linearRampToValueAtTime(0.08, now + idx * 0.08 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.25);
            
            osc.start(now + idx * 0.08);
            osc.stop(now + idx * 0.08 + 0.25);
        });
    },
    playDraw() {
        if (!soundEnabled) return;
        this.init();
        
        const now = this.ctx.currentTime;
        const notes = [311.13, 293.66, 277.18]; // Eb4 -> D4 -> Db4 (descending melancholic)
        
        notes.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, now + idx * 0.12);
            
            gain.gain.setValueAtTime(0, now + idx * 0.12);
            gain.gain.linearRampToValueAtTime(0.06, now + idx * 0.12 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.35);
            
            osc.start(now + idx * 0.12);
            osc.stop(now + idx * 0.12 + 0.35);
        });
    },
    playReset() {
        if (!soundEnabled) return;
        this.init();
        
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(180, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(700, this.ctx.currentTime + 0.22);
        
        gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.22);
        
        osc.start();
        osc.stop(this.ctx.currentTime + 0.25);
    },
    playTheme() {
        if (!soundEnabled) return;
        this.init();
        
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(587.33, this.ctx.currentTime + 0.12); // A4 -> D5 sweep
        
        gain.gain.setValueAtTime(0.05, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.12);
        
        osc.start();
        osc.stop(this.ctx.currentTime + 0.15);
    }
};

// --- Ambient Particles Canvas Engine ---
const ParticlesManager = {
    canvas: null,
    ctx: null,
    list: [],
    animationFrameId: null,
    colors: [],

    init() {
        this.canvas = document.getElementById('particles-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.resize();
        window.addEventListener('resize', () => this.resize());
        this.updateColors();
        this.spawnParticles();
        this.loop();
    },

    resize() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
    },

    updateColors() {
        switch (currentTheme) {
            case 'cyberpunk':
                this.colors = ['#00f0ff', '#ff007f', '#7928ca'];
                break;
            case 'oceanic':
                this.colors = ['#38bdf8', '#fb7185', '#0284c7'];
                break;
            case 'forest':
                this.colors = ['#a7f3d0', '#fcd34d', '#059669'];
                break;
            case 'retro':
                this.colors = ['#ffffff', '#ff4e00', '#00ff22', '#ffff00'];
                break;
        }
    },

    spawnParticles() {
        this.list = [];
        const count = Math.min(Math.floor(window.innerWidth / 30), 50);
        for (let i = 0; i < count; i++) {
            this.list.push(this.createParticle(true));
        }
    },

    createParticle(randomY = false) {
        return {
            x: Math.random() * this.canvas.width,
            y: randomY ? Math.random() * this.canvas.height : this.canvas.height + 10,
            size: Math.random() * 3 + 1,
            speedY: -(Math.random() * 0.4 + 0.1),
            speedX: (Math.random() - 0.5) * 0.25,
            color: this.colors[Math.floor(Math.random() * this.colors.length)],
            alpha: Math.random() * 0.5 + 0.1,
            fadeSpeed: Math.random() * 0.005 + 0.001
        };
    },

    loop() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        for (let i = 0; i < this.list.length; i++) {
            const p = this.list[i];
            
            p.y += p.speedY;
            p.x += p.speedX;
            
            // Loop or reset if out of bounds or faded
            if (p.y < -10 || p.x < -10 || p.x > this.canvas.width + 10) {
                this.list[i] = this.createParticle(false);
                continue;
            }

            this.ctx.save();
            this.ctx.globalAlpha = p.alpha;
            this.ctx.fillStyle = p.color;
            
            if (currentTheme === 'retro') {
                // Pixel retro blocks
                this.ctx.fillRect(p.x, p.y, p.size * 1.5, p.size * 1.5);
            } else {
                // Soft neon circles
                this.ctx.beginPath();
                this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                this.ctx.fill();
            }
            this.ctx.restore();
        }
        
        this.animationFrameId = requestAnimationFrame(() => this.loop());
    }
};

// --- Confetti Victory Canvas Engine ---
const ConfettiManager = {
    canvas: null,
    ctx: null,
    list: [],
    animationFrameId: null,
    isActive: false,

    init() {
        this.canvas = document.getElementById('confetti-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.resize();
        window.addEventListener('resize', () => this.resize());
    },

    resize() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
    },

    start() {
        this.resize();
        this.list = [];
        this.isActive = true;
        
        // Spawn from left and right corners
        const pCount = 120;
        for (let i = 0; i < pCount; i++) {
            this.list.push(this.createConfetti(true));  // Left side
            this.list.push(this.createConfetti(false)); // Right side
        }
        
        if (this.animationFrameId) cancelAnimationFrame(this.animationFrameId);
        this.loop();
        
        // Stop after 3.5 seconds
        setTimeout(() => {
            this.isActive = false;
        }, 3500);
    },

    createConfetti(fromLeft) {
        const x = fromLeft ? 0 : this.canvas.width;
        const y = this.canvas.height * 0.75;
        
        const colors = ParticlesManager.colors;
        const angle = fromLeft ? -Math.PI / 4 : -3 * Math.PI / 4;
        const velocity = Math.random() * 15 + 10;
        const spread = (Math.random() - 0.5) * 0.5;

        return {
            x: x,
            y: y,
            vx: Math.cos(angle + spread) * velocity,
            vy: Math.sin(angle + spread) * velocity,
            size: Math.random() * 8 + 5,
            color: colors[Math.floor(Math.random() * colors.length)],
            rotation: Math.random() * Math.PI * 2,
            rotationSpeed: (Math.random() - 0.5) * 0.2,
            opacity: 1,
            gravity: 0.35,
            drag: 0.96
        };
    },

    loop() {
        if (!this.isActive && this.list.length === 0) {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            return;
        }

        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        for (let i = this.list.length - 1; i >= 0; i--) {
            const c = this.list[i];
            
            c.vx *= c.drag;
            c.vy *= c.drag;
            c.vy += c.gravity;
            
            c.x += c.vx;
            c.y += c.vy;
            c.rotation += c.rotationSpeed;
            
            if (!this.isActive) {
                c.opacity -= 0.015;
            }

            if (c.y > this.canvas.height + 20 || c.opacity <= 0) {
                this.list.splice(i, 1);
                continue;
            }

            this.ctx.save();
            this.ctx.globalAlpha = c.opacity;
            this.ctx.translate(c.x, c.y);
            this.ctx.rotate(c.rotation);
            this.ctx.fillStyle = c.color;
            
            if (currentTheme === 'retro') {
                this.ctx.fillRect(-c.size / 2, -c.size / 2, c.size, c.size);
            } else {
                // Polygon/strip shape
                this.ctx.beginPath();
                this.ctx.moveTo(-c.size / 2, -c.size / 4);
                this.ctx.lineTo(c.size / 2, -c.size / 2);
                this.ctx.lineTo(c.size / 2, c.size / 2);
                this.ctx.lineTo(-c.size / 2, c.size / 4);
                this.ctx.closePath();
                this.ctx.fill();
            }
            this.ctx.restore();
        }

        this.animationFrameId = requestAnimationFrame(() => this.loop());
    }
};

// --- DOM References ---
const selectors = {
    themeSelector: document.getElementById('theme-selector'),
    soundToggle: document.getElementById('sound-toggle'),
    soundIcon: document.getElementById('sound-icon'),
    rulesTrigger: document.getElementById('rules-trigger'),
    rulesModal: document.getElementById('rules-modal'),
    rulesClose: document.getElementById('rules-close'),
    
    configScreen: document.getElementById('config-screen'),
    gameScreen: document.getElementById('game-screen'),
    
    modePvp: document.getElementById('mode-pvp'),
    modeAi: document.getElementById('mode-ai'),
    aiDifficultyContainer: document.getElementById('ai-difficulty-container'),
    diffBtns: document.querySelectorAll('.diff-btn'),
    
    player1Input: document.getElementById('player1-input'),
    player2Input: document.getElementById('player2-input'),
    player2InputGroup: document.getElementById('player2-input-group'),
    player2Label: document.getElementById('player2-label'),
    
    playButton: document.getElementById('play-button'),
    
    scoreP1Card: document.getElementById('score-p1-card'),
    scoreP2Card: document.getElementById('score-p2-card'),
    scoreP1Name: document.getElementById('score-p1-name'),
    scoreP2Name: document.getElementById('score-p2-name'),
    scoreP1Val: document.getElementById('score-p1-val'),
    scoreP2Val: document.getElementById('score-p2-val'),
    scoreDrawVal: document.getElementById('score-draw-val'),
    
    statusBanner: document.getElementById('status-banner'),
    board: document.getElementById('board'),
    cells: document.querySelectorAll('.cell'),
    
    resetButton: document.getElementById('reset-button'),
    quitButton: document.getElementById('quit-button'),
    
    clearHistoryBtn: document.getElementById('clear-history'),
    historyList: document.getElementById('history-list')
};

// --- Initialize Event Listeners & State ---
function initApp() {
    // 1. Theme Initialization
    const savedTheme = localStorage.getItem('xo_theme') || 'cyberpunk';
    setTheme(savedTheme);
    selectors.themeSelector.value = savedTheme;
    selectors.themeSelector.addEventListener('change', (e) => {
        setTheme(e.target.value);
        AudioPlayer.playTheme();
    });

    // 2. Sound Initialization
    const savedSound = localStorage.getItem('xo_sound');
    soundEnabled = savedSound !== 'false';
    updateSoundButtonUI();
    selectors.soundToggle.addEventListener('click', () => {
        soundEnabled = !soundEnabled;
        localStorage.setItem('xo_sound', soundEnabled);
        updateSoundButtonUI();
        AudioPlayer.playTheme(); // Plays instantly if turned on
    });

    // 3. Rules Modal Handlers
    selectors.rulesTrigger.addEventListener('click', () => {
        selectors.rulesModal.classList.add('active');
        AudioPlayer.playTheme();
    });
    selectors.rulesClose.addEventListener('click', () => {
        selectors.rulesModal.classList.remove('active');
    });
    selectors.rulesModal.addEventListener('click', (e) => {
        if (e.target === selectors.rulesModal) {
            selectors.rulesModal.classList.remove('active');
        }
    });

    // 4. Config Screen Configurations
    selectors.modePvp.addEventListener('click', () => selectMode('pvp'));
    selectors.modeAi.addEventListener('click', () => selectMode('ai'));
    
    selectors.diffBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            selectors.diffBtns.forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            aiDifficulty = e.target.dataset.difficulty;
            AudioPlayer.playTheme();
        });
    });

    // 5. Play Button
    selectors.playButton.addEventListener('click', startMatchFlow);

    // 6. Game Screen Buttons
    selectors.resetButton.addEventListener('click', resetBoardFlow);
    selectors.quitButton.addEventListener('click', quitToMainMenuFlow);
    selectors.clearHistoryBtn.addEventListener('click', clearHistoryFlow);

    // 7. Cells Board Clicks
    selectors.cells.forEach(cell => {
        cell.addEventListener('click', handleCellClick);
    });

    // 8. Start Background Engine
    ParticlesManager.init();
    ConfettiManager.init();
}

// Theme Switch Logic
function setTheme(theme) {
    document.body.className = ''; // Reset body classes
    document.body.classList.add('theme-' + theme);
    currentTheme = theme;
    localStorage.setItem('xo_theme', theme);
    
    // Update active particle canvas color schemes
    if (ParticlesManager.canvas) {
        ParticlesManager.updateColors();
        ParticlesManager.spawnParticles();
    }
}

// Sound toggle UI update
function updateSoundButtonUI() {
    if (soundEnabled) {
        selectors.soundIcon.className = 'fa-solid fa-volume-high';
        selectors.soundToggle.style.opacity = '1';
    } else {
        selectors.soundIcon.className = 'fa-solid fa-volume-xmark';
        selectors.soundToggle.style.opacity = '0.6';
    }
}

// Selector Game Mode PVP / Vs AI Card Switch
function selectMode(mode) {
    gameMode = mode;
    AudioPlayer.playTheme();
    
    if (mode === 'pvp') {
        selectors.modePvp.classList.add('active');
        selectors.modeAi.classList.remove('active');
        selectors.aiDifficultyContainer.style.display = 'none';
        
        selectors.player2InputGroup.style.display = 'flex';
        selectors.player2Label.textContent = 'Player 2 (O) Name';
        selectors.player2Input.value = 'Player 2';
    } else {
        selectors.modePvp.classList.remove('active');
        selectors.modeAi.classList.add('active');
        selectors.aiDifficultyContainer.style.display = 'block';
        
        selectors.player2InputGroup.style.display = 'none';
        selectors.player2Input.value = 'CPU AI';
    }
}

// Start Game Match Flow
function startMatchFlow() {
    AudioPlayer.playReset();

    // Set player nicknames
    player1Name = selectors.player1Input.value.trim() || 'Player 1';
    if (gameMode === 'pvp') {
        player2Name = selectors.player2Input.value.trim() || 'Player 2';
    } else {
        const diffLabel = aiDifficulty.charAt(0).toUpperCase() + aiDifficulty.slice(1);
        player2Name = `CPU (${diffLabel})`;
    }

    // Load score stats
    loadScores();
    updateScoreboardUI();

    // Switch screen with animations
    selectors.configScreen.classList.add('hidden');
    selectors.gameScreen.classList.remove('hidden');

    // Load recent history items
    loadHistory();
    renderHistoryUI();

    // Start Board state
    initNewGameSession();
}

// Start new session
function initNewGameSession() {
    boardState = Array(9).fill(null);
    currentPlayer = 'X';
    isGameActive = true;
    
    // UI update
    selectors.cells.forEach(cell => {
        cell.className = 'cell';
    });
    
    selectors.board.className = 'board turn-x';
    selectors.statusBanner.textContent = `${player1Name}'s Turn (X)`;
    selectors.statusBanner.className = 'status-banner';
    
    updateActiveTurnCardUI();
}

// Handle Board Cell Clicks
function handleCellClick(e) {
    const idx = parseInt(e.target.dataset.index);
    
    // Ignore click if taken or AI turn
    if (boardState[idx] !== null || !isGameActive) return;
    if (gameMode === 'ai' && currentPlayer === 'O') return;

    makeMove(idx, 'X');
}

// Perform Move
function makeMove(idx, player) {
    boardState[idx] = player;
    const cell = selectors.cells[idx];
    cell.classList.add(player.toLowerCase(), 'taken');
    
    AudioPlayer.playClick(player === 'X');

    // Check Win/Draw
    const winCombo = checkWinCombo(boardState, player);
    if (winCombo) {
        handleWin(player, winCombo);
        return;
    }
    
    if (checkDraw(boardState)) {
        handleDraw();
        return;
    }

    // Switch turns
    currentPlayer = currentPlayer === 'X' ? 'O' : 'X';
    
    // UI updates for turn swap
    selectors.statusBanner.className = `status-banner`;
    if (currentPlayer === 'X') {
        selectors.board.className = 'board turn-x';
        selectors.statusBanner.textContent = `${player1Name}'s Turn (X)`;
    } else {
        selectors.board.className = 'board turn-o';
        selectors.statusBanner.textContent = `${player2Name}'s Turn (O)`;
    }
    updateActiveTurnCardUI();

    // If AI Mode and AI turn
    if (gameMode === 'ai' && currentPlayer === 'O' && isGameActive) {
        setTimeout(handleAIMove, 550); // slight delay for natural look
    }
}

// Evaluate Win lines
function checkWinCombo(board, player) {
    for (let combo of WINNING_COMBOS) {
        const [a, b, c] = combo;
        if (board[a] === player && board[b] === player && board[c] === player) {
            return combo;
        }
    }
    return null;
}

function checkDraw(board) {
    return !board.includes(null);
}

// Win Handling
function handleWin(winner, combo) {
    isGameActive = false;
    AudioPlayer.playWin();
    ConfettiManager.start();

    // Highlight cells
    combo.forEach(idx => {
        selectors.cells[idx].classList.add('win-highlight');
    });

    const winnerName = winner === 'X' ? player1Name : player2Name;
    selectors.statusBanner.textContent = `${winnerName} Wins!`;
    selectors.statusBanner.className = `status-banner win-${winner.toLowerCase()}`;

    // Score update
    if (winner === 'X') {
        player1Wins++;
    } else {
        player2Wins++;
    }
    saveScores();
    updateScoreboardUI();

    // Update history log
    addMatchHistoryItem(winnerName, winner === 'X' ? 'win' : 'lose');
}

// Draw Handling
function handleDraw() {
    isGameActive = false;
    AudioPlayer.playDraw();
    
    selectors.statusBanner.textContent = `Match Draw!`;
    selectors.statusBanner.className = 'status-banner';

    draws++;
    saveScores();
    updateScoreboardUI();

    addMatchHistoryItem('Draw', 'draw');
}

// AI logic controller
function handleAIMove() {
    let moveIdx;
    
    if (aiDifficulty === 'easy') {
        moveIdx = getRandomMove();
    } else if (aiDifficulty === 'medium') {
        // 65% chance smart minimax, 35% random
        if (Math.random() < 0.65) {
            moveIdx = getBestMove();
        } else {
            moveIdx = getRandomMove();
            if (moveIdx === -1) moveIdx = getBestMove(); // Fallback
        }
    } else {
        // Impossible - 100% best minimax
        moveIdx = getBestMove();
    }

    if (moveIdx !== -1 && isGameActive) {
        makeMove(moveIdx, 'O');
    }
}

// Easy AI: random picks
function getRandomMove() {
    const empties = boardState.map((val, idx) => val === null ? idx : null).filter(val => val !== null);
    if (empties.length === 0) return -1;
    return empties[Math.floor(Math.random() * empties.length)];
}

// Impossible AI: minimax core
function getBestMove() {
    let bestVal = -Infinity;
    let bestMove = -1;
    
    // Loop all cell choices
    for (let i = 0; i < 9; i++) {
        if (boardState[i] === null) {
            boardState[i] = 'O'; // Make test move for AI
            const moveVal = minimax(boardState, 0, false);
            boardState[i] = null; // Undo move
            
            if (moveVal > bestVal) {
                bestVal = moveVal;
                bestMove = i;
            }
        }
    }
    return bestMove;
}

// Minimax decision tree
function minimax(tempBoard, depth, isMaximizing) {
    const score = evaluateBoard(tempBoard);
    
    // Terminal scores
    if (score === 10) return score - depth; // Prefer winning earlier
    if (score === -10) return score + depth; // Prefer losing later
    if (!tempBoard.includes(null)) return 0; // Draw

    if (isMaximizing) {
        let best = -Infinity;
        for (let i = 0; i < 9; i++) {
            if (tempBoard[i] === null) {
                tempBoard[i] = 'O';
                best = Math.max(best, minimax(tempBoard, depth + 1, false));
                tempBoard[i] = null;
            }
        }
        return best;
    } else {
        let best = Infinity;
        for (let i = 0; i < 9; i++) {
            if (tempBoard[i] === null) {
                tempBoard[i] = 'X';
                best = Math.min(best, minimax(tempBoard, depth + 1, true));
                tempBoard[i] = null;
            }
        }
        return best;
    }
}

// Evaluate board for minimax
function evaluateBoard(board) {
    for (let combo of WINNING_COMBOS) {
        const [a, b, c] = combo;
        if (board[a] && board[a] === board[b] && board[a] === board[c]) {
            return board[a] === 'O' ? 10 : -10;
        }
    }
    return 0;
}

// UI highlights active score cards
function updateActiveTurnCardUI() {
    selectors.scoreP1Card.classList.remove('active-turn', 'p1-turn', 'p2-turn');
    selectors.scoreP2Card.classList.remove('active-turn', 'p1-turn', 'p2-turn');
    
    if (isGameActive) {
        if (currentPlayer === 'X') {
            selectors.scoreP1Card.classList.add('active-turn', 'p1-turn');
        } else {
            selectors.scoreP2Card.classList.add('active-turn', 'p2-turn');
        }
    }
}

// Scoreboard UI updates
function updateScoreboardUI() {
    selectors.scoreP1Name.textContent = player1Name;
    selectors.scoreP2Name.textContent = player2Name;
    selectors.scoreP1Val.textContent = player1Wins;
    selectors.scoreP2Val.textContent = player2Wins;
    selectors.scoreDrawVal.textContent = draws;
}

// Load Scores based on Mode
function loadScores() {
    const key = `xo_scores_${gameMode}`;
    const data = localStorage.getItem(key);
    
    if (data) {
        const scores = JSON.parse(data);
        player1Wins = scores.p1Wins || 0;
        player2Wins = scores.p2Wins || 0;
        draws = scores.draws || 0;
    } else {
        player1Wins = 0;
        player2Wins = 0;
        draws = 0;
    }
}

// Save Scores based on Mode
function saveScores() {
    const key = `xo_scores_${gameMode}`;
    const scores = {
        p1Wins: player1Wins,
        p2Wins: player2Wins,
        draws: draws
    };
    localStorage.setItem(key, JSON.stringify(scores));
}

// Reset board flow
function resetBoardFlow() {
    AudioPlayer.playReset();
    initNewGameSession();
}

// Return to Config screen
function quitToMainMenuFlow() {
    AudioPlayer.playReset();
    
    selectors.gameScreen.classList.add('hidden');
    selectors.configScreen.classList.remove('hidden');
    
    // Stop victory animation if running
    ConfettiManager.isActive = false;
}

// Local Storage Match History logic
function loadHistory() {
    const key = `xo_history_${gameMode}`;
    const data = localStorage.getItem(key);
    matchHistory = data ? JSON.parse(data) : [];
}

function addMatchHistoryItem(winner, type) {
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const item = {
        winner: winner,
        type: type, // 'win', 'lose', 'draw'
        timestamp: timestamp
    };
    
    matchHistory.unshift(item); // Add to top
    if (matchHistory.length > 8) matchHistory.pop(); // Keep top 8
    
    const key = `xo_history_${gameMode}`;
    localStorage.setItem(key, JSON.stringify(matchHistory));
    renderHistoryUI();
}

function renderHistoryUI() {
    selectors.historyList.innerHTML = '';
    
    if (matchHistory.length === 0) {
        selectors.historyList.innerHTML = `<div class="history-item"><span style="color: var(--text-muted);">No recent matches.</span></div>`;
        return;
    }
    
    matchHistory.forEach(item => {
        const div = document.createElement('div');
        div.className = 'history-item';
        
        let outcomeClass = 'draw';
        let displayText = 'Match ended in Draw';
        
        if (item.type === 'win') {
            outcomeClass = 'win-x';
            displayText = `${item.winner} won`;
        } else if (item.type === 'lose') {
            outcomeClass = 'win-o';
            displayText = `${item.winner} won`;
        }
        
        div.innerHTML = `
            <span class="history-time">${item.timestamp}</span>
            <span class="history-outcome ${outcomeClass}">${displayText}</span>
        `;
        selectors.historyList.appendChild(div);
    });
}

function clearHistoryFlow() {
    AudioPlayer.playReset();
    matchHistory = [];
    const key = `xo_history_${gameMode}`;
    localStorage.removeItem(key);
    
    // Also reset current scores in local storage for this mode
    player1Wins = 0;
    player2Wins = 0;
    draws = 0;
    saveScores();
    updateScoreboardUI();
    
    renderHistoryUI();
}

// Initialize Application
document.addEventListener('DOMContentLoaded', initApp);
