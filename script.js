// ==================== 1. 設定區 ====================
const URL = "https://teachablemachine.withgoogle.com/models/PCTTkPFGk/";

let model, ctx, maxPredictions;
let videoElement, canvasElement;

// ==================== 2. 狀態機與計數變數 ====================
let appState = "NOT_STARTED"; 
let standingStartTime = null; 
let currentPose = "standing"; 
let squatCount = 0;           

// ==================== 3. 主程式初始化 ====================
async function init() {
    if (appState !== "NOT_STARTED") return;
    
    document.getElementById("start-btn").style.display = "none";
    document.getElementById("status-text").innerText = "📷 鏡頭啟動中...";

    videoElement = document.getElementById("video");
    canvasElement = document.getElementById("canvas");

    // 1. 強制向鏡頭要權限
    const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: 640, height: 480, facingMode: "user" }, 
        audio: false 
    });
    videoElement.srcObject = stream;

    // 🔥 核心修正一：直接下達原生指令，逼迫瀏覽器立刻播放並填充 readyState 數據！
    try {
        await videoElement.play();
    } catch(e) {
        console.log("視訊自動播放受阻，等待使用者點擊補救", e);
    }

    // 2. 載入模型結構
    document.getElementById("status-text").innerText = "🧠 正在串接雲端 AI 大腦...";
    model = await tmPose.load(URL + "model.json", URL + "metadata.json");
    maxPredictions = model.getTotalClasses();

    // 3. 設定畫布尺寸
    canvasElement.width = 640;
    canvasElement.height = 480;
    ctx = canvasElement.getContext("2d");

    // 4. 生成機率條
    const labelContainer = document.getElementById("label-container");
    labelContainer.innerHTML = "";
    for (let i = 0; i < maxPredictions; i++) {
        labelContainer.appendChild(document.createElement("div"));
    }

    appState = "UNJUSTIFIED"; 

    // 5. 立即進入主預測迴圈
    window.requestAnimationFrame(loop);
}

// ==================== 4. 主循環迴圈 ====================
async function loop() {
    if (appState === "FINISHED") return; 

    // 🔥 核心修正二：降低 readyState 門檻。只要瀏覽器有抓到元數據(HAVE_METADATA)或是可以播放，就直接放行 AI 進行預測！
    if (videoElement.readyState >= 1 && model) {
        await predict();
    }
    window.requestAnimationFrame(loop);
}

// ==================== 5. AI 核心判斷與深蹲狀態機 ====================
async function predict() {
    const { pose, prediction } = await model.estimatePose(videoElement);
    
    // 渲染視訊到畫布上
    ctx.clearRect(0, 0, 640, 480);
    ctx.drawImage(videoElement, 0, 0, 640, 480);

    // 繪製骨架
    if (pose && pose.keypoints) {
        tmPose.drawKeypoints(pose.keypoints, 0.5, ctx);
        tmPose.drawSkeleton(pose.keypoints, 0.5, ctx);
    }

    if (!prediction || prediction.length === 0) return;

    let highestClass = currentPose; 
    let highestProb = 0;
    const labelContainer = document.getElementById("label-container");

    for (let i = 0; i < maxPredictions; i++) {
        const className = prediction[i].className;
        const classProb = prediction[i].probability;

        if (labelContainer && labelContainer.childNodes[i]) {
            labelContainer.childNodes[i].innerHTML = `
                <div class="flex justify-between mb-0.5"><span>${className}</span><span>${(classProb*100).toFixed(0)}%</span></div>
                <div class="w-full bg-gray-700 h-1 rounded-full overflow-hidden"><div class="bg-teal-500 h-1 rounded-full" style="width: ${classProb*100}%"></div></div>
            `;
        }

        if (classProb > highestProb) {
            highestProb = classProb;
            if (classProb > 0.85) highestClass = className;
        }
    }

    currentPose = highestClass;

    const panel = document.getElementById("status-panel");
    const statusText = document.getElementById("status-text");
    const suggestionText = document.getElementById("suggestion-text");
    const stateTag = document.getElementById("current-state");

    stateTag.innerText = `目前狀態: ${appState} (${currentPose})`;

    // ==================== 核心需求邏輯狀態機 ====================
    if (appState === "UNJUSTIFIED") {
        panel.className = "w-full md:w-[400px] bg-gray-800 border border-gray-700 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[440px]";
        statusText.className = "text-2xl font-black text-amber-400";
        statusText.innerText = "❌ 尚未就位";
        suggestionText.innerText = "請移動到畫面中央，並保持【側面站立】姿勢。";

        if (currentPose === "standing") {
            appState = "LOCKED_1S";
            standingStartTime = Date.now(); 
        }
    }

    else if (appState === "LOCKED_1S") {
        if (currentPose !== "standing") {
            appState = "UNJUSTIFIED";
            standingStartTime = null;
        } else {
            const duration = (Date.now() - standingStartTime) / 1000;
            statusText.innerText = `⏱️ 就位鎖定中 (${duration.toFixed(1)}s)`;
            
            if (duration >= 1.0) { 
                appState = "READY_TO_SQUAT";
            }
        }
    }

    else if (appState === "READY_TO_SQUAT") {
        panel.className = "w-full md:w-[400px] bg-gray-800 border border-teal-500 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[440px]";
        statusText.className = "text-2xl font-black text-emerald-400";
        statusText.innerText = "🧍 請開始下蹲...";
        suggestionText.innerText = "保持核心收緊，屁股慢慢往後坐。";

        if (currentPose === "correct") {
            appState = "SQUATTING"; 
        }
        else if (currentPose === "hunched") {
            panel.className = "w-full md:w-[400px] bg-red-950 border border-red-500 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[440px] animate-pulse";
            statusText.className = "text-xl font-bold text-red-500";
            statusText.innerText = "⚠️ 警告：你駝背了！";
            suggestionText.innerText = "請立刻挺胸，背部打直，避免腰椎受傷。";
        }
        else if (currentPose === "leaning") {
            panel.className = "w-full md:w-[400px] bg-amber-950 border border-amber-500 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[440px]";
            statusText.className = "text-xl font-bold text-amber-500";
            statusText.innerText = "⚠️ 警告：上半身太前傾！";
            suggestionText.innerText = "重心請放回腳底板中央，屁股再往後坐一點。";
        }
    }

    else if (appState === "SQUATTING") {
        panel.className = "w-full md:w-[400px] bg-gray-800 border border-emerald-400 rounded-2xl p-6 shadow-xl flex flex-col justify-between min-h-[440px]";
        statusText.className = "text-2xl font-black text-teal-400";
        statusText.innerText = "🏋️‍♂️ 下蹲完成！請站起...";
        suggestionText.innerText = "非常好，雙腳踩穩地面，發力向上站直。";

        if (currentPose === "standing") {
            squatCount++;
            document.getElementById("counter").innerText = squatCount;

            if (squatCount >= 10) {
                appState = "FINISHED";
                statusText.className = "text-3xl font-black text-yellow-400 text-center w-full";
                statusText.innerText = "🎉 挑戰成功！";
                suggestionText.className = "text-center text-white font-bold mt-2";
                suggestionText.innerText = "太厲害了！你已完美完成 10 次標準深蹲訓練！";
                
                if (videoElement.srcObject) {
                    videoElement.srcObject.getTracks().forEach(track => track.stop());
                }
            } else {
                appState = "READY_TO_SQUAT";
            }
        }
    }
}