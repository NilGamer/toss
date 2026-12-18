const stage     = document.querySelector("#stage")
const toss      = document.querySelector("#toss")
const coin      = document.querySelector("#coin")
const shadow    = document.querySelector("#shadow")
const glow      = document.querySelector("#glow")
const flipBtn   = document.querySelector("#flip")
const resultEl  = document.querySelector("#status")   // renamed: `status` clashes with window.status
const muteBtn   = document.querySelector("#mute")
const resetBtn  = document.querySelector("#reset")
const headsEl   = document.querySelector("#headsCount")
const tailsEl   = document.querySelector("#tailsCount")
const splitBar  = document.querySelector("#splitBar")
const streakEl  = document.querySelector("#streak")
const historyEl = document.querySelector("#history")


const STORAGE_KEY = "toss-stats-v1"
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches

let rotation = 0        // total Y rotation of the coin so far (multiple of 180)
let flipping = false
let muted = false
let state = loadState()

/* ---------- state ---------- */
function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (saved && typeof saved.heads === "number") return saved
  } catch (e) {}
  return { heads: 0, tails: 0, history: [] }
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch (e) {}
}

/* ---------- fair random ---------- */
function randomSide() {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0] % 2 === 0 ? "heads" : "tails"
}

/* ---------- sound ---------- */
let audioCtx
function ring(freq, when, dur, vol) {
  const o = audioCtx.createOscillator()
  const g = audioCtx.createGain()
  o.type = "sine"
  o.frequency.value = freq
  g.gain.setValueAtTime(0, when)
  g.gain.linearRampToValueAtTime(vol, when + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur)
  o.connect(g).connect(audioCtx.destination)
  o.start(when)
  o.stop(when + dur)
}
function playSound(kind) {
  if (muted) return
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)()
    const t = audioCtx.currentTime
    if (kind === "launch") {
      ring(1800, t, 0.12, 0.08)
    } else {
      ring(2637, t, 0.9, 0.12)
      ring(3951, t, 0.5, 0.05)
      ring(2637, t + 0.16, 0.6, 0.05)   // small bounce
    }
  } catch (e) {}
}

/* ---------- the flip ---------- */
function flipCoin() {
  if (flipping) return
  flipping = true
  flipBtn.disabled = true
  stage.classList.remove("tails-win")
  setResult("Flipping…", "")

  const result = randomSide()
  const wantTail = result === "tails"

  // Spin forward by 5–8 full turns, then land on the right face.
  const turns = 5 + Math.floor(Math.random() * 4)
  let target = rotation + turns * 360
  const landsOnTails = (target % 360) !== 0
  if (wantTail !== landsOnTails) target += 180
  const from = rotation
  rotation = target

  playSound("launch")

  const duration = reduceMotion ? 400 : 2300
  const ease = { duration, fill: "forwards" }

  // 1. Spin with a little forward tilt mid-air
  const spin = coin.animate([
    { transform: `rotateX(0deg)  rotateY(${from}deg)`, offset: 0 },
    { transform: `rotateX(22deg) rotateY(${from + (target - from) * 0.55}deg)`, offset: 0.55, easing: "ease-out" },
    { transform: `rotateX(0deg)  rotateY(${target}deg)`, offset: 1 }
  ], { ...ease, easing: "cubic-bezier(.25,.6,.35,1)" })

  // 2. Arc up and down, with a small bounce on landing
  const rise = reduceMotion ? 0 : -Math.min(window.innerHeight * 0.32, 240)
  toss.animate([
    { transform: "translateY(0) scale(1)",              offset: 0,    easing: "cubic-bezier(.2,.7,.3,1)" },
    { transform: `translateY(${rise}px) scale(1.18)`,   offset: 0.42, easing: "cubic-bezier(.6,0,.9,.4)" },
    { transform: "translateY(0) scale(1)",              offset: 0.8,  easing: "cubic-bezier(.2,.7,.3,1)" },
    { transform: `translateY(-16px) scale(1.02)`, offset: 0.88, easing: "ease-in" },
    { transform: "translateY(0) scale(1)",              offset: 1 }
  ], ease)

  // 3. Shadow shrinks as the coin rises
  shadow.animate([
    { transform: "scale(1)",   opacity: 1,   offset: 0 },
    { transform: "scale(.45)", opacity: .35, offset: 0.42 },
    { transform: "scale(1)",   opacity: 1,   offset: 0.8 },
    { transform: "scale(.9)",   opacity: .9, offset: 0.88 },
    { transform: "scale(1)",   opacity: 1,   offset: 1 }
  ], ease)

  spin.finished.then(() => {
    // Commit the final pose so the next flip starts from here (no snap back).
    coin.getAnimations().concat(toss.getAnimations(), shadow.getAnimations()).forEach(a => a.cancel())
    coin.style.transform = `rotateY(${target}deg)`
    land(result)
  }).catch(() => {})
}

function land(result) {
  playSound("land")
  if (result === "tails") stage.classList.add("tails-win")
  glow.classList.remove("pulse")
  void glow.offsetWidth          // restart animation
  glow.classList.add("pulse")

  state[result] += 1
  state.history.push(result === "heads" ? "H" : "T")
  state.history = state.history.slice(-12)
  saveState()

  setResult(result.toUpperCase(), result)
  render()
  flipping = false
  flipBtn.disabled = false
  flipBtn.focus({ preventScroll: true })
}

/* ---------- UI ---------- */
function setResult(text, kind) {
  resultEl.textContent = text
  resultEl.className = "result" + (kind ? " is-" + kind : "") + (!kind && text !== "Flipping…" ? " is-idle" : "")
  if (!kind && text === "Flipping…") resultEl.classList.remove("is-idle")
}

function currentStreak() {
  const h = state.history
  if (!h.length) return null
  const last = h[h.length - 1]
  let n = 0
  for (let i = h.length - 1; i >= 0 && h[i] === last; i--) n++
  return { side: last === "H" ? "heads" : "tails", n }
}

function render() {
  const total = state.heads + state.tails
  headsEl.textContent = state.heads
  tailsEl.textContent = state.tails
  splitBar.style.width = (total ? (state.heads / total) * 100 : 50) + "%"

  const s = currentStreak()
  if (!s) streakEl.textContent = "No flips yet"
  else if (s.n === 1) streakEl.textContent = `${total} flip${total === 1 ? "" : "s"} so far`
  else streakEl.textContent = `${s.n} ${s.side} in a row`

  // Only rebuild chips when needed so the newest one animates alone
  const existing = historyEl.children.length
  if (existing !== state.history.length || existing === 0) {
    historyEl.innerHTML = ""
    state.history.forEach((v, i) => {
      const li = document.createElement("li")
      li.className = v.toLowerCase()
      li.textContent = v
      li.setAttribute("aria-label", v === "H" ? "Heads" : "Tails")
      if (i !== state.history.length - 1) li.style.animation = "none"
      historyEl.appendChild(li)
    })
  }
}

function resetStats() {
  state = { heads: 0, tails: 0, history: [] }
  saveState()
  historyEl.innerHTML = ""
  render()
  setResult("Ready when you are", "")
}

/* ---------- events ---------- */
flipBtn.addEventListener("click", flipCoin)
resetBtn.addEventListener("click", resetStats)

muteBtn.addEventListener("click", () => {
  muted = !muted
  muteBtn.setAttribute("aria-pressed", String(muted))
  muteBtn.title = muted ? "Sound off" : "Sound on"
  muteBtn.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound")
})

document.addEventListener("keydown", (e) => {
  if (e.code === "Space" && e.target === document.body) {
    e.preventDefault()
    flipCoin()
  }
})

setResult("Ready when you are", "")
render()
