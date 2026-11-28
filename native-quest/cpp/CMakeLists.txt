cmake_minimum_required(VERSION 3.22)
project(pingvcb_vr LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Native App Glue from Android NDK
add_library(native_app_glue STATIC
    ${ANDROID_NDK}/sources/android/native_app_glue/android_native_app_glue.c
)
target_include_directories(native_app_glue PUBLIC
    ${ANDROID_NDK}/sources/android/native_app_glue
)

# Khronos OpenXR Android Loader (arm64-v8a)
set(OPENXR_PREFAB ${CMAKE_CURRENT_SOURCE_DIR}/../third_party/openxr/extracted/prefab/modules)
add_library(openxr_loader SHARED IMPORTED)
set_target_properties(openxr_loader PROPERTIES
    IMPORTED_LOCATION ${OPENXR_PREFAB}/openxr_loader/libs/android.arm64-v8a/libopenxr_loader.so
    INTERFACE_INCLUDE_DIRECTORIES ${OPENXR_PREFAB}/headers/include
)

add_library(pingvcb_vr SHARED
    main.cpp
)

set(CMAKE_SHARED_LINKER_FLAGS "${CMAKE_SHARED_LINKER_FLAGS} -u ANativeActivity_onCreate")

target_include_directories(pingvcb_vr PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}
    ${OPENXR_PREFAB}/headers/include
)

target_link_libraries(pingvcb_vr
    native_app_glue
    openxr_loader
    EGL
    GLESv3
    android
    log
)
