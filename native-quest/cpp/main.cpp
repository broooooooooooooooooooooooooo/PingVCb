#define XR_USE_PLATFORM_ANDROID
#define XR_USE_GRAPHICS_API_OPENGL_ES

#include <android/log.h>
#include <android_native_app_glue.h>
#include <EGL/egl.h>
#include <GLES3/gl31.h>
#include <jni.h>
#include <openxr/openxr.h>
#include <openxr/openxr_platform.h>

#include <vector>
#include <string>
#include <cmath>
#include <cstring>
#include <chrono>

#include "math3d.h"
#include "game.h"
#include "renderer.h"

#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, "PingVCbVR", __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, "PingVCbVR", __VA_ARGS__)

static JavaVM* gJvm = nullptr;
static jclass gMainActivityClass = nullptr;
static jmethodID gMidStartHost = nullptr;
static jmethodID gMidStopCP = nullptr;
static jmethodID gMidPublish = nullptr;
static jmethodID gMidPlaySound = nullptr;

static PingPongGame* gGame = nullptr;

static JNIEnv* getEnv(bool& didAttach) {
    didAttach = false;
    if (!gJvm) return nullptr;
    JNIEnv* env = nullptr;
    if (gJvm->GetEnv((void**)&env, JNI_VERSION_1_6) == JNI_EDETACHED) {
        if (gJvm->AttachCurrentThread(&env, nullptr) == 0) didAttach = true;
    }
    return env;
}

static void jniPlaySoundBridge(int type, float intensity) {
    bool attached = false;
    JNIEnv* env = getEnv(attached);
    if (env && gMainActivityClass && gMidPlaySound) {
        env->CallStaticVoidMethod(gMainActivityClass, gMidPlaySound, (jint)type, (jfloat)intensity);
    }
    if (attached) gJvm->DetachCurrentThread();
}

static void jniPublishHostStateBridge(const std::string& payload) {
    bool attached = false;
    JNIEnv* env = getEnv(attached);
    if (env && gMainActivityClass && gMidPublish) {
        jstring jstr = env->NewStringUTF(payload.c_str());
        env->CallStaticVoidMethod(gMainActivityClass, gMidPublish, jstr);
        env->DeleteLocalRef(jstr);
    }
    if (attached) gJvm->DetachCurrentThread();
}

static std::string jniStartHostBridge() {
    std::string code = "----";
    bool attached = false;
    JNIEnv* env = getEnv(attached);
    if (env && gMainActivityClass && gMidStartHost) {
        jstring jcode = (jstring)env->CallStaticObjectMethod(gMainActivityClass, gMidStartHost);
        if (jcode) {
            const char* chars = env->GetStringUTFChars(jcode, nullptr);
            if (chars) {
                code = chars;
                env->ReleaseStringUTFChars(jcode, chars);
            }
            env->DeleteLocalRef(jcode);
        }
    }
    if (attached) gJvm->DetachCurrentThread();
    return code;
}

static void jniStopCrossPlayBridge() {
    bool attached = false;
    JNIEnv* env = getEnv(attached);
    if (env && gMainActivityClass && gMidStopCP) {
        env->CallStaticVoidMethod(gMainActivityClass, gMidStopCP);
    }
    if (attached) gJvm->DetachCurrentThread();
}

// --- JNI Callbacks from CrossPlayClient.java ---
extern "C" {

JNIEXPORT void JNICALL Java_com_pingvcb_quest_MainActivity_nativeOnRoomReady(JNIEnv* env, jclass, jstring jcode) {
    if (!gGame || !jcode) return;
    const char* c = env->GetStringUTFChars(jcode, nullptr);
    {
        std::lock_guard<std::mutex> lk(gGame->netMutex);
        gGame->roomCode = c ? c : "";
        gGame->isHostingRoom = true;
    }
    if (c) env->ReleaseStringUTFChars(jcode, c);
}

JNIEXPORT void JNICALL Java_com_pingvcb_quest_MainActivity_nativeOnPeerConnected(JNIEnv* env, jclass, jstring jplat) {
    if (!gGame) return;
    const char* p = jplat ? env->GetStringUTFChars(jplat, nullptr) : nullptr;
    {
        std::lock_guard<std::mutex> lk(gGame->netMutex);
        gGame->remotePlatform = (p && p[0]) ? p : "CB";
        gGame->isMultiplayer = true;
        gGame->pendingRematch = true;
    }
    if (p) env->ReleaseStringUTFChars(jplat, p);
}

JNIEXPORT void JNICALL Java_com_pingvcb_quest_MainActivity_nativeOnPeerDisconnected(JNIEnv*, jclass) {
    if (!gGame) return;
    std::lock_guard<std::mutex> lk(gGame->netMutex);
    gGame->isMultiplayer = false;
    gGame->remotePlatform = "AI";
}

JNIEXPORT void JNICALL Java_com_pingvcb_quest_MainActivity_nativeOnGuestPose(
    JNIEnv*, jclass,
    jfloat px, jfloat py, jfloat pz,
    jfloat qx, jfloat qy, jfloat qz, jfloat qw,
    jfloat vx, jfloat vy, jfloat vz,
    jfloat hx, jfloat hy, jfloat hz) {
    if (!gGame) return;
    std::lock_guard<std::mutex> lk(gGame->netMutex);
    // Mirror guest (+Z) coordinates onto opponent (-Z) side
    gGame->remoteTargetPos = {-px, py, -pz};
    Quat flipY = Quat::fromAxisAngle({0, 1, 0}, 3.1415926f);
    gGame->remoteTargetRot = (flipY * Quat{qx, qy, qz, qw}).norm();
    gGame->remoteVel = {-vx, vy, -vz};
    gGame->remoteHeadTarget = {-hx, std::max(1.25f, hy), -hz};
}

JNIEXPORT void JNICALL Java_com_pingvcb_quest_MainActivity_nativeOnGuestServe(JNIEnv*, jclass, jfloat targetX) {
    if (!gGame) return;
    std::lock_guard<std::mutex> lk(gGame->netMutex);
    gGame->pendingGuestServe = true;
    gGame->pendingGuestServeX = targetX;
}

JNIEXPORT void JNICALL Java_com_pingvcb_quest_MainActivity_nativeOnRematch(JNIEnv*, jclass) {
    if (!gGame) return;
    std::lock_guard<std::mutex> lk(gGame->netMutex);
    gGame->pendingRematch = true;
}

} // extern "C"

struct SwapchainEye {
    XrSwapchain handle = XR_NULL_HANDLE;
    int32_t width = 0;
    int32_t height = 0;
    std::vector<XrSwapchainImageOpenGLESKHR> images;
    std::vector<GLuint> fbos;
    GLuint depthRbo = 0;
};

struct AppState {
    bool resumed = false;
    bool sessionRunning = false;
    XrSessionState sessionState = XR_SESSION_STATE_UNKNOWN;

    EGLDisplay eglDisplay = EGL_NO_DISPLAY;
    EGLConfig eglConfig = nullptr;
    EGLContext eglContext = EGL_NO_CONTEXT;
    EGLSurface eglSurface = EGL_NO_SURFACE;

    XrInstance instance = XR_NULL_HANDLE;
    XrSystemId systemId = XR_NULL_SYSTEM_ID;
    XrSession session = XR_NULL_HANDLE;
    XrSpace appSpace = XR_NULL_HANDLE;
    XrSpace viewSpace = XR_NULL_HANDLE;

    XrActionSet actionSet = XR_NULL_HANDLE;
    XrAction poseAction = XR_NULL_HANDLE;
    XrAction triggerAction = XR_NULL_HANDLE;
    XrAction btnAAction = XR_NULL_HANDLE;
    XrAction btnBAction = XR_NULL_HANDLE;
    XrAction stickAction = XR_NULL_HANDLE;
    XrAction hapticAction = XR_NULL_HANDLE;
    XrPath handPaths[2] = {XR_NULL_PATH, XR_NULL_PATH};
    XrSpace handSpaces[2] = {XR_NULL_HANDLE, XR_NULL_HANDLE};

    std::vector<SwapchainEye> eyes;
    VRRenderer renderer;
    PingPongGame game;

    int dominantHand = 1; // 0 = left, 1 = right
    Vec3 playerOffset{0.0f, 0.0f, TableConst::LENGTH * 0.5f + 0.65f};
    bool prevTrigger = false;
    bool prevBtnA = false;
    bool prevBtnB = false;
};

static AppState* gApp = nullptr;

static void pulseHapticsBridge(float intensity, float durationSec) {
    if (!gApp || !gApp->sessionRunning || gApp->hapticAction == XR_NULL_HANDLE) return;
    XrHapticVibration vib{XR_TYPE_HAPTIC_VIBRATION};
    vib.amplitude = std::clamp(intensity, 0.1f, 1.0f);
    vib.duration = (XrDuration)(durationSec * 1e9);
    vib.frequency = XR_FREQUENCY_UNSPECIFIED;

    XrHapticActionInfo info{XR_TYPE_HAPTIC_ACTION_INFO};
    info.action = gApp->hapticAction;
    info.subactionPath = gApp->handPaths[gApp->dominantHand];
    xrApplyHapticFeedback(gApp->session, &info, (const XrHapticBaseHeader*)&vib);
}

static void handleAppCmd(struct android_app* app, int32_t cmd) {
    auto* st = (AppState*)app->userData;
    if (!st) return;
    if (cmd == APP_CMD_RESUME) st->resumed = true;
    else if (cmd == APP_CMD_PAUSE) st->resumed = false;
}

static bool initEGL(AppState& st) {
    st.eglDisplay = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    if (st.eglDisplay == EGL_NO_DISPLAY) return false;
    if (!eglInitialize(st.eglDisplay, nullptr, nullptr)) return false;

    const EGLint cfgAttribs[] = {
        EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
        EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8,
        EGL_DEPTH_SIZE, 0,
        EGL_SURFACE_TYPE, EGL_PBUFFER_BIT,
        EGL_NONE
    };
    EGLint numCfg = 0;
    if (!eglChooseConfig(st.eglDisplay, cfgAttribs, &st.eglConfig, 1, &numCfg) || numCfg == 0) {
        return false;
    }

    const EGLint ctxAttribs[] = {
        EGL_CONTEXT_MAJOR_VERSION, 3,
        EGL_CONTEXT_MINOR_VERSION, 1,
        EGL_NONE
    };
    st.eglContext = eglCreateContext(st.eglDisplay, st.eglConfig, EGL_NO_CONTEXT, ctxAttribs);
    if (st.eglContext == EGL_NO_CONTEXT) return false;

    const EGLint pbAttribs[] = {EGL_WIDTH, 16, EGL_HEIGHT, 16, EGL_NONE};
    st.eglSurface = eglCreatePbufferSurface(st.eglDisplay, st.eglConfig, pbAttribs);
    if (st.eglSurface == EGL_NO_SURFACE) return false;

    return eglMakeCurrent(st.eglDisplay, st.eglSurface, st.eglSurface, st.eglContext) == EGL_TRUE;
}

static bool initOpenXR(struct android_app* androidApp, AppState& st) {
    PFN_xrInitializeLoaderKHR pfnInitLoader = nullptr;
    xrGetInstanceProcAddr(XR_NULL_HANDLE, "xrInitializeLoaderKHR", (PFN_xrVoidFunction*)&pfnInitLoader);
    if (pfnInitLoader) {
        XrLoaderInitInfoAndroidKHR loaderInfo{XR_TYPE_LOADER_INIT_INFO_ANDROID_KHR};
        loaderInfo.applicationVM = androidApp->activity->vm;
        loaderInfo.applicationContext = androidApp->activity->clazz;
        pfnInitLoader((const XrLoaderInitInfoBaseHeaderKHR*)&loaderInfo);
    }

    const char* exts[] = {
        XR_KHR_ANDROID_CREATE_INSTANCE_EXTENSION_NAME,
        XR_KHR_OPENGL_ES_ENABLE_EXTENSION_NAME
    };
    XrInstanceCreateInfoAndroidKHR androidCreate{XR_TYPE_INSTANCE_CREATE_INFO_ANDROID_KHR};
    androidCreate.applicationVM = androidApp->activity->vm;
    androidCreate.applicationActivity = androidApp->activity->clazz;

    XrInstanceCreateInfo instInfo{XR_TYPE_INSTANCE_CREATE_INFO};
    instInfo.next = &androidCreate;
    std::strcpy(instInfo.applicationInfo.applicationName, "PingVCb VR");
    instInfo.applicationInfo.applicationVersion = 3;
    std::strcpy(instInfo.applicationInfo.engineName, "PingVCbNativeXR");
    instInfo.applicationInfo.engineVersion = 1;
    instInfo.applicationInfo.apiVersion = XR_API_VERSION_1_0;
    instInfo.enabledExtensionCount = 2;
    instInfo.enabledExtensionNames = exts;

    XrResult res = xrCreateInstance(&instInfo, &st.instance);
    if (XR_FAILED(res)) {
        LOGE("xrCreateInstance failed: %d", res);
        return false;
    }

    XrSystemGetInfo sysInfo{XR_TYPE_SYSTEM_GET_INFO};
    sysInfo.formFactor = XR_FORM_FACTOR_HEAD_MOUNTED_DISPLAY;
    res = xrGetSystem(st.instance, &sysInfo, &st.systemId);
    if (XR_FAILED(res)) {
        LOGE("xrGetSystem failed: %d", res);
        return false;
    }

    // Mandatory OpenXR GLES graphics requirements query
    PFN_xrGetOpenGLESGraphicsRequirementsKHR pfnGetGlesReq = nullptr;
    xrGetInstanceProcAddr(st.instance, "xrGetOpenGLESGraphicsRequirementsKHR", (PFN_xrVoidFunction*)&pfnGetGlesReq);
    if (pfnGetGlesReq) {
        XrGraphicsRequirementsOpenGLESKHR req{XR_TYPE_GRAPHICS_REQUIREMENTS_OPENGL_ES_KHR};
        pfnGetGlesReq(st.instance, st.systemId, &req);
    }

    if (!initEGL(st)) {
        LOGE("initEGL failed");
        return false;
    }

    XrGraphicsBindingOpenGLESAndroidKHR gfxBind{XR_TYPE_GRAPHICS_BINDING_OPENGL_ES_ANDROID_KHR};
    gfxBind.display = st.eglDisplay;
    gfxBind.config = st.eglConfig;
    gfxBind.context = st.eglContext;

    XrSessionCreateInfo sessInfo{XR_TYPE_SESSION_CREATE_INFO};
    sessInfo.next = &gfxBind;
    sessInfo.systemId = st.systemId;
    res = xrCreateSession(st.instance, &sessInfo, &st.session);
    if (XR_FAILED(res)) {
        LOGE("xrCreateSession failed: %d", res);
        return false;
    }

    // Reference spaces: try LOCAL_FLOOR -> STAGE -> LOCAL
    XrReferenceSpaceCreateInfo spaceInfo{XR_TYPE_REFERENCE_SPACE_CREATE_INFO};
    spaceInfo.poseInReferenceSpace = {{0, 0, 0, 1}, {0, 0, 0}};
    const XrReferenceSpaceType prefSpaces[] = {
        XR_REFERENCE_SPACE_TYPE_LOCAL_FLOOR,
        XR_REFERENCE_SPACE_TYPE_STAGE,
        XR_REFERENCE_SPACE_TYPE_LOCAL
    };
    for (auto spType : prefSpaces) {
        spaceInfo.referenceSpaceType = spType;
        if (XR_SUCCEEDED(xrCreateReferenceSpace(st.session, &spaceInfo, &st.appSpace))) {
            break;
        }
    }
    spaceInfo.referenceSpaceType = XR_REFERENCE_SPACE_TYPE_VIEW;
    xrCreateReferenceSpace(st.session, &spaceInfo, &st.viewSpace);

    // Swapchains
    uint32_t viewCount = 0;
    xrEnumerateViewConfigurationViews(st.instance, st.systemId, XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO, 0, &viewCount, nullptr);
    std::vector<XrViewConfigurationView> views(viewCount, {XR_TYPE_VIEW_CONFIGURATION_VIEW});
    xrEnumerateViewConfigurationViews(st.instance, st.systemId, XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO, viewCount, &viewCount, views.data());

    uint32_t fmtCount = 0;
    xrEnumerateSwapchainFormats(st.session, 0, &fmtCount, nullptr);
    std::vector<int64_t> fmts(fmtCount);
    xrEnumerateSwapchainFormats(st.session, fmtCount, &fmtCount, fmts.data());
    int64_t chosenFmt = GL_SRGB8_ALPHA8;
    bool foundSrgb = false;
    for (int64_t f : fmts) {
        if (f == GL_SRGB8_ALPHA8) { foundSrgb = true; break; }
    }
    if (!foundSrgb && !fmts.empty()) chosenFmt = fmts[0];

    st.eyes.resize(viewCount);
    for (uint32_t i = 0; i < viewCount; ++i) {
        auto& eye = st.eyes[i];
        eye.width = (int32_t)views[i].recommendedImageRectWidth;
        eye.height = (int32_t)views[i].recommendedImageRectHeight;

        XrSwapchainCreateInfo scInfo{XR_TYPE_SWAPCHAIN_CREATE_INFO};
        scInfo.usageFlags = XR_SWAPCHAIN_USAGE_COLOR_ATTACHMENT_BIT | XR_SWAPCHAIN_USAGE_SAMPLED_BIT;
        scInfo.format = chosenFmt;
        scInfo.sampleCount = 1;
        scInfo.width = eye.width;
        scInfo.height = eye.height;
        scInfo.faceCount = 1;
        scInfo.arraySize = 1;
        scInfo.mipCount = 1;
        xrCreateSwapchain(st.session, &scInfo, &eye.handle);

        uint32_t imgCount = 0;
        xrEnumerateSwapchainImages(eye.handle, 0, &imgCount, nullptr);
        eye.images.resize(imgCount, {XR_TYPE_SWAPCHAIN_IMAGE_OPENGL_ES_KHR});
        xrEnumerateSwapchainImages(eye.handle, imgCount, &imgCount, (XrSwapchainImageBaseHeader*)eye.images.data());

        glGenRenderbuffers(1, &eye.depthRbo);
        glBindRenderbuffer(GL_RENDERBUFFER, eye.depthRbo);
        glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH_COMPONENT24, eye.width, eye.height);

        eye.fbos.resize(imgCount);
        glGenFramebuffers(imgCount, eye.fbos.data());
        for (uint32_t j = 0; j < imgCount; ++j) {
            glBindFramebuffer(GL_FRAMEBUFFER, eye.fbos[j]);
            glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, eye.images[j].image, 0);
            glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_RENDERBUFFER, eye.depthRbo);
        }
        glBindFramebuffer(GL_FRAMEBUFFER, 0);
    }

    // Touch Controller Actions
    XrActionSetCreateInfo asInfo{XR_TYPE_ACTION_SET_CREATE_INFO};
    std::strcpy(asInfo.actionSetName, "gameplay");
    std::strcpy(asInfo.localizedActionSetName, "Gameplay");
    xrCreateActionSet(st.instance, &asInfo, &st.actionSet);

    xrStringToPath(st.instance, "/user/hand/left", &st.handPaths[0]);
    xrStringToPath(st.instance, "/user/hand/right", &st.handPaths[1]);

    auto makeAct = [&](const char* name, XrActionType type, XrAction* out) {
        XrActionCreateInfo ai{XR_TYPE_ACTION_CREATE_INFO};
        ai.actionType = type;
        std::strcpy(ai.actionName, name);
        std::strcpy(ai.localizedActionName, name);
        ai.countSubactionPaths = 2;
        ai.subactionPaths = st.handPaths;
        xrCreateAction(st.actionSet, &ai, out);
    };
    makeAct("hand_pose", XR_ACTION_TYPE_POSE_INPUT, &st.poseAction);
    makeAct("trigger", XR_ACTION_TYPE_FLOAT_INPUT, &st.triggerAction);
    makeAct("btn_a", XR_ACTION_TYPE_BOOLEAN_INPUT, &st.btnAAction);
    makeAct("btn_b", XR_ACTION_TYPE_BOOLEAN_INPUT, &st.btnBAction);
    makeAct("thumbstick", XR_ACTION_TYPE_VECTOR2F_INPUT, &st.stickAction);
    makeAct("haptic", XR_ACTION_TYPE_VIBRATION_OUTPUT, &st.hapticAction);

    auto pathOf = [&](const char* s) { XrPath p = XR_NULL_PATH; xrStringToPath(st.instance, s, &p); return p; };
    std::vector<XrActionSuggestedBinding> bindings = {
        {st.poseAction, pathOf("/user/hand/left/input/grip/pose")},
        {st.poseAction, pathOf("/user/hand/right/input/grip/pose")},
        {st.triggerAction, pathOf("/user/hand/left/input/trigger/value")},
        {st.triggerAction, pathOf("/user/hand/right/input/trigger/value")},
        {st.btnAAction, pathOf("/user/hand/right/input/a/click")},
        {st.btnAAction, pathOf("/user/hand/left/input/x/click")},
        {st.btnBAction, pathOf("/user/hand/right/input/b/click")},
        {st.btnBAction, pathOf("/user/hand/left/input/y/click")},
        {st.stickAction, pathOf("/user/hand/right/input/thumbstick")},
        {st.stickAction, pathOf("/user/hand/left/input/thumbstick")},
        {st.hapticAction, pathOf("/user/hand/left/output/haptic")},
        {st.hapticAction, pathOf("/user/hand/right/output/haptic")}
    };
    XrInteractionProfileSuggestedBinding sugg{XR_TYPE_INTERACTION_PROFILE_SUGGESTED_BINDING};
    sugg.interactionProfile = pathOf("/interaction_profiles/oculus/touch_controller");
    sugg.suggestedBindings = bindings.data();
    sugg.countSuggestedBindings = (uint32_t)bindings.size();
    xrSuggestInteractionProfileBindings(st.instance, &sugg);

    XrSessionActionSetsAttachInfo attach{XR_TYPE_SESSION_ACTION_SETS_ATTACH_INFO};
    attach.countActionSets = 1;
    attach.actionSets = &st.actionSet;
    xrAttachSessionActionSets(st.session, &attach);

    for (int i = 0; i < 2; ++i) {
        XrActionSpaceCreateInfo asi{XR_TYPE_ACTION_SPACE_CREATE_INFO};
        asi.action = st.poseAction;
        asi.subactionPath = st.handPaths[i];
        asi.poseInActionSpace = {{0, 0, 0, 1}, {0, 0, 0}};
        xrCreateActionSpace(st.session, &asi, &st.handSpaces[i]);
    }

    return st.renderer.init();
}

static void pollXrEvents(AppState& st, bool& quit) {
    XrEventDataBuffer ev{XR_TYPE_EVENT_DATA_BUFFER};
    while (xrPollEvent(st.instance, &ev) == XR_SUCCESS) {
        if (ev.type == XR_TYPE_EVENT_DATA_SESSION_STATE_CHANGED) {
            auto* sc = (XrEventDataSessionStateChanged*)&ev;
            st.sessionState = sc->state;
            if (sc->state == XR_SESSION_STATE_READY) {
                XrSessionBeginInfo bi{XR_TYPE_SESSION_BEGIN_INFO};
                bi.primaryViewConfigurationType = XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO;
                if (XR_SUCCEEDED(xrBeginSession(st.session, &bi))) {
                    st.sessionRunning = true;
                }
            } else if (sc->state == XR_SESSION_STATE_STOPPING) {
                xrEndSession(st.session);
                st.sessionRunning = false;
            } else if (sc->state == XR_SESSION_STATE_EXITING || sc->state == XR_SESSION_STATE_LOSS_PENDING) {
                quit = true;
            }
        }
        ev.type = XR_TYPE_EVENT_DATA_BUFFER;
    }
}

void android_main(struct android_app* androidApp) {
    gJvm = androidApp->activity->vm;
    JNIEnv* env = nullptr;
    gJvm->AttachCurrentThread(&env, nullptr);
    if (env) {
        jclass localCls = env->GetObjectClass(androidApp->activity->clazz);
        gMainActivityClass = (jclass)env->NewGlobalRef(localCls);
        env->DeleteLocalRef(localCls);
        gMidStartHost = env->GetStaticMethodID(gMainActivityClass, "jniStartHost", "()Ljava/lang/String;");
        gMidStopCP = env->GetStaticMethodID(gMainActivityClass, "jniStopCrossPlay", "()V");
        gMidPublish = env->GetStaticMethodID(gMainActivityClass, "jniPublishHostState", "(Ljava/lang/String;)V");
        gMidPlaySound = env->GetStaticMethodID(gMainActivityClass, "jniPlaySound", "(IF)V");
    }

    AppState st;
    gApp = &st;
    gGame = &st.game;
    st.game.cb.playSound = jniPlaySoundBridge;
    st.game.cb.pulseHaptics = pulseHapticsBridge;
    st.game.cb.publishHostState = jniPublishHostStateBridge;

    androidApp->userData = &st;
    androidApp->onAppCmd = handleAppCmd;

    if (!initOpenXR(androidApp, st)) {
        LOGE("OpenXR initialization failed!");
        return;
    }

    const Quat gripOffset = Quat::fromAxisAngle({1, 0, 0}, -1.05f);
    auto lastClock = std::chrono::steady_clock::now();
    bool quit = false;

    while (!androidApp->destroyRequested && !quit) {
        int events = 0;
        android_poll_source* source = nullptr;
        int timeout = (st.sessionRunning ? 0 : 16);
        while (ALooper_pollOnce(timeout, nullptr, &events, (void**)&source) >= 0) {
            if (source) source->process(androidApp, source);
            if (androidApp->destroyRequested) break;
            timeout = 0;
        }

        pollXrEvents(st, quit);
        if (!st.sessionRunning) continue;

        XrFrameWaitInfo waitInfo{XR_TYPE_FRAME_WAIT_INFO};
        XrFrameState frameState{XR_TYPE_FRAME_STATE};
        if (XR_FAILED(xrWaitFrame(st.session, &waitInfo, &frameState))) continue;

        XrFrameBeginInfo beginInfo{XR_TYPE_FRAME_BEGIN_INFO};
        xrBeginFrame(st.session, &beginInfo);

        auto now = std::chrono::steady_clock::now();
        float dt = std::chrono::duration<float>(now - lastClock).count();
        lastClock = now;
        dt = std::clamp(dt, 0.001f, 0.04f);

        // Sync Touch Controller inputs
        XrActiveActionSet activeSet{st.actionSet, XR_NULL_PATH};
        XrActionsSyncInfo syncInfo{XR_TYPE_ACTIONS_SYNC_INFO};
        syncInfo.countActiveActionSets = 1;
        syncInfo.activeActionSets = &activeSet;
        xrSyncActions(st.session, &syncInfo);

        // Read dominant hand 6DoF pose
        XrSpaceLocation handLoc{XR_TYPE_SPACE_LOCATION};
        xrLocateSpace(st.handSpaces[st.dominantHand], st.appSpace, frameState.predictedDisplayTime, &handLoc);
        if (handLoc.locationFlags & XR_SPACE_LOCATION_POSITION_VALID_BIT) {
            st.game.p1.prevPos = st.game.p1.pos;
            Vec3 rawPos{handLoc.pose.position.x, handLoc.pose.position.y, handLoc.pose.position.z};
            st.game.p1.pos = rawPos + st.playerOffset;
            Vec3 instVel = (st.game.p1.pos - st.game.p1.prevPos) * (1.0f / dt);
            st.game.p1.vel = lerp(st.game.p1.vel, instVel, 0.55f);
        }
        if (handLoc.locationFlags & XR_SPACE_LOCATION_ORIENTATION_VALID_BIT) {
            Quat rawQ{handLoc.pose.orientation.x, handLoc.pose.orientation.y,
                      handLoc.pose.orientation.z, handLoc.pose.orientation.w};
            st.game.p1.rot = (rawQ * gripOffset).norm();
        }

        // Read buttons (both hands)
        auto getTrigger = [&](int h) {
            XrActionStateGetInfo gi{XR_TYPE_ACTION_STATE_GET_INFO, nullptr, st.triggerAction, st.handPaths[h]};
            XrActionStateFloat f{XR_TYPE_ACTION_STATE_FLOAT};
            xrGetActionStateFloat(st.session, &gi, &f);
            return f.isActive ? f.currentState : 0.0f;
        };
        auto getBool = [&](XrAction act, int h) {
            XrActionStateGetInfo gi{XR_TYPE_ACTION_STATE_GET_INFO, nullptr, act, st.handPaths[h]};
            XrActionStateBoolean b{XR_TYPE_ACTION_STATE_BOOLEAN};
            xrGetActionStateBoolean(st.session, &gi, &b);
            return b.isActive && b.currentState;
        };

        bool trig = (getTrigger(0) > 0.6f) || (getTrigger(1) > 0.6f);
        if (trig && !st.prevTrigger) {
            st.game.launchServe(1, st.game.p1.pos.x);
        }
        st.prevTrigger = trig;

        // A / X button toggles Cross-Play Room hosting
        bool btnA = getBool(st.btnAAction, 0) || getBool(st.btnAAction, 1);
        if (btnA && !st.prevBtnA) {
            if (!st.game.isHostingRoom) {
                std::string code = jniStartHostBridge();
                std::lock_guard<std::mutex> lk(st.game.netMutex);
                st.game.roomCode = code;
                st.game.isHostingRoom = true;
            } else {
                jniStopCrossPlayBridge();
                std::lock_guard<std::mutex> lk(st.game.netMutex);
                st.game.isHostingRoom = false;
                st.game.isMultiplayer = false;
                st.game.roomCode = "";
                st.game.remotePlatform = "AI";
            }
        }
        st.prevBtnA = btnA;

        // B / Y button swaps dominant hand (Right <-> Left)
        bool btnB = getBool(st.btnBAction, 0) || getBool(st.btnBAction, 1);
        if (btnB && !st.prevBtnB) {
            st.dominantHand = 1 - st.dominantHand;
        }
        st.prevBtnB = btnB;

        // Thumbstick adjusts standing distance & lateral offset
        XrActionStateGetInfo stickGi{XR_TYPE_ACTION_STATE_GET_INFO, nullptr, st.stickAction, st.handPaths[st.dominantHand]};
        XrActionStateVector2f stick{XR_TYPE_ACTION_STATE_VECTOR2F};
        xrGetActionStateVector2f(st.session, &stickGi, &stick);
        if (stick.isActive) {
            if (std::abs(stick.currentState.y) > 0.25f) {
                st.playerOffset.z = std::clamp(st.playerOffset.z - stick.currentState.y * dt * 0.8f,
                                               TableConst::LENGTH * 0.5f + 0.15f, TableConst::LENGTH * 0.5f + 1.45f);
            }
            if (std::abs(stick.currentState.x) > 0.25f) {
                st.playerOffset.x = std::clamp(st.playerOffset.x + stick.currentState.x * dt * 0.8f, -0.9f, 0.9f);
            }
        }

        // Locate head pose for physics/network
        XrSpaceLocation headLoc{XR_TYPE_SPACE_LOCATION};
        xrLocateSpace(st.viewSpace, st.appSpace, frameState.predictedDisplayTime, &headLoc);
        Vec3 headPos = st.playerOffset + Vec3{0, 1.55f, 0};
        if (headLoc.locationFlags & XR_SPACE_LOCATION_POSITION_VALID_BIT) {
            headPos = Vec3{headLoc.pose.position.x, headLoc.pose.position.y, headLoc.pose.position.z} + st.playerOffset;
        }

        st.game.update(dt, headPos);

        // Render stereo eyes
        std::vector<XrCompositionLayerProjectionView> projViews(st.eyes.size(), {XR_TYPE_COMPOSITION_LAYER_PROJECTION_VIEW});
        std::vector<XrCompositionLayerBaseHeader*> layers;
        XrCompositionLayerProjection layer{XR_TYPE_COMPOSITION_LAYER_PROJECTION};

        if (frameState.shouldRender) {
            XrViewLocateInfo vli{XR_TYPE_VIEW_LOCATE_INFO};
            vli.viewConfigurationType = XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO;
            vli.displayTime = frameState.predictedDisplayTime;
            vli.space = st.appSpace;
            XrViewState viewState{XR_TYPE_VIEW_STATE};
            uint32_t vc = (uint32_t)st.eyes.size();
            std::vector<XrView> xrViews(vc, {XR_TYPE_VIEW});
            xrLocateViews(st.session, &vli, &viewState, vc, &vc, xrViews.data());

            for (uint32_t i = 0; i < vc; ++i) {
                auto& eye = st.eyes[i];
                uint32_t imgIdx = 0;
                XrSwapchainImageAcquireInfo acq{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};
                xrAcquireSwapchainImage(eye.handle, &acq, &imgIdx);

                XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO};
                wi.timeout = XR_INFINITE_DURATION;
                xrWaitSwapchainImage(eye.handle, &wi);

                glBindFramebuffer(GL_FRAMEBUFFER, eye.fbos[imgIdx]);
                glViewport(0, 0, eye.width, eye.height);

                Vec3 eyePos = Vec3{xrViews[i].pose.position.x, xrViews[i].pose.position.y, xrViews[i].pose.position.z} + st.playerOffset;
                Quat eyeOri{xrViews[i].pose.orientation.x, xrViews[i].pose.orientation.y,
                            xrViews[i].pose.orientation.z, xrViews[i].pose.orientation.w};
                Mat4 viewMat = Mat4::viewFromPose(eyePos, eyeOri);
                Mat4 projMat = Mat4::fromXrFov(xrViews[i].fov, 0.05f, 50.0f);

                st.renderer.renderEye(viewMat, projMat, eyePos, st.game);

                glBindFramebuffer(GL_FRAMEBUFFER, 0);
                XrSwapchainImageReleaseInfo rel{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
                xrReleaseSwapchainImage(eye.handle, &rel);

                projViews[i].pose = xrViews[i].pose;
                projViews[i].fov = xrViews[i].fov;
                projViews[i].subImage.swapchain = eye.handle;
                projViews[i].subImage.imageRect = {{0, 0}, {eye.width, eye.height}};
            }

            layer.space = st.appSpace;
            layer.viewCount = (uint32_t)projViews.size();
            layer.views = projViews.data();
            layers.push_back((XrCompositionLayerBaseHeader*)&layer);
        }

        XrFrameEndInfo endInfo{XR_TYPE_FRAME_END_INFO};
        endInfo.displayTime = frameState.predictedDisplayTime;
        endInfo.environmentBlendMode = XR_ENVIRONMENT_BLEND_MODE_OPAQUE;
        endInfo.layerCount = (uint32_t)layers.size();
        endInfo.layers = layers.data();
        xrEndFrame(st.session, &endInfo);
    }

    jniStopCrossPlayBridge();
    gGame = nullptr;
    gApp = nullptr;
}
