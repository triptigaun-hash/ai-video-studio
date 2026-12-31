const storyInput = document.querySelector("#story");
const lookSelect = document.querySelector("#look");
const formatSelect = document.querySelector("#format");
const generateButton = document.querySelector("#generate");
const charCount = document.querySelector("#charCount");
const status = document.querySelector("#status");
const statusText = document.querySelector("#statusText");
const progress = document.querySelector("#progress");
const progressBar = document.querySelector("#progressBar");
const video = document.querySelector("#video");
const canvasOverlay = document.querySelector("#canvasOverlay");
const settings = document.querySelector("#settings");
const apiUrlInput = document.querySelector("#apiUrl");
const accessCodeInput = document.querySelector("#accessCode");

apiUrlInput.value = localStorage.getItem("frameforge-api-url") || "";
accessCodeInput.value = sessionStorage.getItem("frameforge-access-code") || "";

storyInput.addEventListener("input", () => {
  charCount.textContent = `${storyInput.value.length} / 6000`;
});
formatSelect.addEventListener("change", () => {
  document.querySelector("#durationLabel").textContent = formatSelect.value;
});
document.querySelector("#settingsOpen").addEventListener("click", () => settings.showModal());
document.querySelector("#saveSettings").addEventListener("click", () => {
  localStorage.setItem("frameforge-api-url", apiUrlInput.value.trim().replace(/\/+$/, ""));
  sessionStorage.setItem("frameforge-access-code", accessCodeInput.value);
  settings.close();
  setStatus("Settings saved in this browser.");
});

function setStatus(message, isError = false) {
  statusText.textContent = message;
  status.classList.toggle("error", isError);
}

function getSettings() {
  const apiBase = apiUrlInput.value.trim().replace(/\/+$/, "");
  const accessCode = accessCodeInput.value.trim();
  if (!apiBase || !accessCode) {
    settings.showModal();
    throw new Error("Enter the backend URL and app access code in Settings.");
  }
  let parsed;
  try {
    parsed = new URL(apiBase);
  } catch {
    throw new Error("The backend URL is not valid.");
  }
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("Use an HTTPS backend URL.");
  }
  return { apiBase, accessCode };
}

async function apiRequest(url, options, accessCode) {
  const response = await fetch(url, {
    ...options,
    headers: {
      authorization: `Bearer ${accessCode}`,
      ...(options.headers || {})
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status}).`);
  return body;
}

async function waitForVideo(apiBase, accessCode, id) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 12 * 60 * 1000) {
    const prediction = await apiRequest(
      `${apiBase}/api/generations/${encodeURIComponent(id)}`,
      { method: "GET" },
      accessCode
    );
    if (prediction.status === "succeeded") return prediction.videoUrls;
    if (prediction.status === "failed" || prediction.status === "canceled") {
      throw new Error(prediction.error || `Generation ${prediction.status}.`);
    }
    const elapsed = Math.floor((Date.now() - startedAt) / 1000);
    const progressPercent = Math.min(92, 12 + Math.floor(elapsed / 6));
    progressBar.style.width = `${progressPercent}%`;
    setStatus(`Creating your video… ${prediction.status || "processing"}`);
    await new Promise((resolve) => setTimeout(resolve, 4000));
  }
  throw new Error("This generation is taking longer than expected. Check the provider dashboard before starting another.");
}

generateButton.addEventListener("click", async () => {
  const prompt = storyInput.value.trim();
  if (prompt.length < 8) {
    setStatus("Add a little more detail to your scene first.", true);
    storyInput.focus();
    return;
  }

  generateButton.disabled = true;
  generateButton.textContent = "Preparing your scene…";
  progress.hidden = false;
  progressBar.style.width = "8%";
  video.hidden = true;
  video.removeAttribute("src");
  canvasOverlay.hidden = false;
  try {
    const { apiBase, accessCode } = getSettings();
    setStatus("Sending your scene to the video model…");
    const created = await apiRequest(`${apiBase}/api/generations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt, direction: lookSelect.value, aspectRatio: formatSelect.value })
    }, accessCode);
    if (!created.id) throw new Error("The provider did not return a generation ID.");
    const videoUrls = await waitForVideo(apiBase, accessCode, created.id);
    if (!videoUrls.length) throw new Error("The model finished but returned no video URL.");
    video.src = videoUrls[0];
    video.hidden = false;
    canvasOverlay.hidden = true;
    video.load();
    progressBar.style.width = "100%";
    setStatus("Your video is ready. Save it if you want to keep it.");
  } catch (error) {
    setStatus(error.message, true);
    progress.hidden = true;
  } finally {
    generateButton.disabled = false;
    generateButton.innerHTML = '<span>✦</span> Generate video <span class="arrow">→</span>';
  }
});
