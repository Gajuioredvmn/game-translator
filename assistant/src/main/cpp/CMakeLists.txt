cmake_minimum_required(VERSION 3.22.1)
project(llamajni C CXX)

include(FetchContent)

# 全部靜態連結進 libllamajni.so，打包最簡單
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(LLAMA_CURL OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_SERVER OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TOOLS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_COMMON OFF CACHE BOOL "" FORCE)
# 看圖模組（mtmd）
set(LLAMA_BUILD_MTMD ON CACHE BOOL "" FORCE)
set(LLAMA_SUBPROCESS OFF CACHE BOOL "" FORCE)
set(MTMD_VIDEO OFF CACHE BOOL "" FORCE)
set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
set(GGML_OPENMP OFF CACHE BOOL "" FORCE)
set(GGML_LLAMAFILE ON CACHE BOOL "" FORCE)
# Snapdragon 8 Elite 支援 dotprod / i8mm / fp16 指令，量化模型會快很多
# ARM 官方 KleidiAI 加速矩陣運算（讀題目、Q4_0/Q8_0 模型更快）
set(GGML_CPU_KLEIDIAI OFF CACHE BOOL "" FORCE) # 開了會當掉，先關
set(GGML_CPU_ARM_ARCH "armv8.2-a+dotprod+i8mm+fp16" CACHE STRING "" FORCE)

# 固定用一個確定的版本（不要每次打包都抓當天最新的：引擎一天改好幾次，行為會在我們沒改任何東西時自己變）。
# 要升級時改這個標籤，並先用 llamajni.cpp 對新版標頭檢查過。
FetchContent_Declare(
    llama
    GIT_REPOSITORY https://github.com/ggml-org/llama.cpp
    GIT_TAG b13005
    GIT_SHALLOW TRUE
)
FetchContent_MakeAvailable(llama)

add_library(llamajni SHARED llamajni.cpp)
target_compile_features(llamajni PRIVATE cxx_std_17)
target_link_libraries(llamajni PRIVATE mtmd llama ggml android log)
