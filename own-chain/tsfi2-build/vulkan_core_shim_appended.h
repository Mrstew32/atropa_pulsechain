/* --- container build shim: VK_KHR_dynamic_rendering_local_read fwd-compat typedefs
   (stale system Vulkan headers predate these; loose void* args suffice here since
   the project only stores the fn-ptrs via vkGetDeviceProcAddr, never calls them) --- */
#ifndef VK_KHR_dynamic_rendering_local_read
typedef void (VKAPI_PTR *PFN_vkCmdSetRenderingAttachmentLocationsKHR)(VkCommandBuffer, const void*);
typedef void (VKAPI_PTR *PFN_vkCmdSetRenderingInputAttachmentIndicesKHR)(VkCommandBuffer, const void*);
#endif

/* --- container build shim (cont.): Vulkan 1.4 + local_read feature struct --- */
#ifndef VK_API_VERSION_1_4
#define VK_API_VERSION_1_4 VK_MAKE_API_VERSION(0, 1, 4, 0)
#endif
#ifndef VK_KHR_dynamic_rendering_local_read_SHIM_STRUCT
#define VK_KHR_dynamic_rendering_local_read_SHIM_STRUCT 1
#define VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_DYNAMIC_RENDERING_LOCAL_READ_FEATURES_KHR ((VkStructureType)1000232000)
typedef struct VkPhysicalDeviceDynamicRenderingLocalReadFeaturesKHR {
    VkStructureType sType;
    void* pNext;
    VkBool32 dynamicRenderingLocalRead;
} VkPhysicalDeviceDynamicRenderingLocalReadFeaturesKHR;
#endif
