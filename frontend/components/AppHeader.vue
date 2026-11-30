<script setup lang="ts">
const auth = useAuthStore();
const route = useRoute();
const mobileOpen = ref(false);
const searchOpen = ref(false); // ช่องค้นหาเต็มแถบ (จอกลาง md–xl ที่แสดงเป็นไอคอน)

async function doLogout() {
  mobileOpen.value = false;
  await auth.logout();
}

// ปิดเมนูมือถืออัตโนมัติเมื่อเปลี่ยนหน้า
watch(() => route.fullPath, () => { mobileOpen.value = false; searchOpen.value = false; });
</script>

<template>
  <header class="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-gray-200">
    <div class="relative max-w-7xl mx-auto px-4 h-20 flex items-center gap-4">
      <!-- Logo -->
      <NuxtLink to="/" class="flex items-center shrink-0" @click="mobileOpen = false">
        <img src="/logo-112.webp" srcset="/logo-112.webp 2x, /logo-168.webp 3x" width="56" height="56" alt="ติดจอ" class="h-14 w-auto rounded-lg object-contain" />
      </NuxtLink>

      <!-- Desktop nav -->
      <nav class="hidden md:flex items-center gap-1 lg:ml-2 whitespace-nowrap" aria-label="เมนูหลัก">
        <NuxtLink to="/movies?type=movie" class="btn-ghost text-sm">หนัง</NuxtLink>
        <NuxtLink to="/series" class="btn-ghost text-sm">ซีรีส์</NuxtLink>
        <NuxtLink to="/movies?sort=popularity" class="btn-ghost text-sm hidden xl:inline-flex">ยอดนิยม</NuxtLink>
        <NuxtLink to="/reviews" class="btn-ghost text-sm hidden xl:inline-flex">รีวิวล่าสุด</NuxtLink>
        <NuxtLink to="/upcoming" class="btn-ghost text-sm hidden lg:inline-flex">เข้าฉายเร็ว ๆ นี้</NuxtLink>
        <NuxtLink to="/news" class="btn-ghost text-sm">ข่าว</NuxtLink>
        <NuxtLink to="/clips" class="btn-ghost text-sm"><span class="lg:hidden">คลิป</span><span class="hidden lg:inline">คลิปจากติดจอ</span></NuxtLink>
      </nav>

      <!-- ค้นหา: จอใหญ่ = ช่องแคบ ขยายไปทางซ้ายตอนพิมพ์ (ไม่ดันเมนู) · จอกลาง = ไอคอน กดแล้วขยายเต็มแถบ -->
      <div class="hidden xl:block relative ml-auto w-56 h-10 shrink-0">
        <SearchBox placeholder="ค้นหาหนัง ซีรีส์" class="!absolute right-0 top-0 w-full focus-within:w-[26rem] transition-[width] duration-200 z-10" />
      </div>
      <button type="button" class="hidden md:inline-flex xl:hidden ml-auto p-2 rounded-lg text-gray-700 hover:bg-gray-100"
        aria-label="ค้นหา" :aria-expanded="searchOpen" @click="searchOpen = true">
        <Icon name="search" class="w-6 h-6" />
      </button>

      <!-- Desktop auth -->
      <div class="hidden md:flex items-center gap-1 lg:gap-2 whitespace-nowrap">
        <template v-if="auth.isAuthenticated">
          <NuxtLink v-if="auth.isModerator" to="/admin" class="btn-outline text-sm">Admin</NuxtLink>
          <NotificationBell />
          <NuxtLink to="/watchlist" class="w-10 h-10 rounded-full flex items-center justify-center text-gray-700 hover:bg-gray-100 transition" title="Watchlist" aria-label="Watchlist"><Icon name="bookmark" class="w-[22px] h-[22px]" /></NuxtLink>
          <NuxtLink :to="`/u/${auth.user?.username}`" class="flex items-center gap-2">
            <img v-if="auth.user?.avatarUrl" :src="auth.user.avatarUrl" class="w-8 h-8 rounded-full shrink-0" />
            <div v-else class="w-8 h-8 rounded-full bg-brand-500 text-white flex items-center justify-center font-bold text-sm">
              {{ auth.user?.displayName?.[0]?.toUpperCase() }}
            </div>
          </NuxtLink>
          <NuxtLink to="/account" class="w-10 h-10 rounded-full flex items-center justify-center text-gray-700 hover:bg-gray-100 transition" title="ตั้งค่าบัญชี" aria-label="ตั้งค่าบัญชี"><Icon name="settings" class="w-[22px] h-[22px]" /></NuxtLink>
          <button @click="auth.logout()" class="btn-ghost text-sm">ออก</button>
        </template>
        <template v-else>
          <NuxtLink to="/auth/login" class="btn-ghost text-sm">เข้าสู่ระบบ</NuxtLink>
          <NuxtLink to="/auth/register" class="btn-primary text-sm">สมัคร</NuxtLink>
        </template>
      </div>

      <!-- Mobile: ค้นหา + แจ้งเตือน + hamburger -->
      <NotificationBell v-if="auth.isAuthenticated" class="md:hidden ml-auto" />
      <button
        class="md:hidden -mr-2 p-2 text-gray-700 rounded-lg hover:bg-gray-100"
        :class="!auth.isAuthenticated && 'ml-auto'"
        :aria-expanded="mobileOpen"
        aria-label="เมนู"
        @click="mobileOpen = !mobileOpen"
      >
        <svg v-if="!mobileOpen" xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <line x1="4" y1="7" x2="20" y2="7" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="17" x2="20" y2="17" />
        </svg>
        <svg v-else xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" />
        </svg>
      </button>
    </div>

    <!-- ค้นหาเต็มแถบ (จอกลาง) -->
    <div v-if="searchOpen" class="hidden md:block xl:hidden">
      <div class="fixed inset-x-0 top-20 h-screen bg-black/30" @click="searchOpen = false" />
      <div class="absolute inset-x-0 top-0 h-20 bg-white z-10" @keydown.esc="searchOpen = false">
        <div class="max-w-3xl mx-auto h-full px-4 flex items-center gap-2">
          <SearchBox class="flex-1" autofocus @done="searchOpen = false" />
          <button type="button" class="p-2 rounded-lg text-gray-600 hover:bg-gray-100" aria-label="ปิดช่องค้นหา" @click="searchOpen = false"><Icon name="x" class="w-6 h-6" /></button>
        </div>
      </div>
    </div>

    <!-- Mobile panel -->
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="opacity-0 -translate-y-2"
      enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition duration-100 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div v-if="mobileOpen" class="md:hidden border-t border-gray-200 bg-white shadow-lg">
        <div class="px-4 py-4 space-y-4">
          <!-- Search -->
          <SearchBox @done="mobileOpen = false" />

          <!-- Nav links (ปุ่มใหญ่ กดง่าย) -->
          <nav class="flex flex-col">
            <NuxtLink to="/movies?type=movie" class="py-3.5 border-b border-gray-100 text-gray-800 font-medium" @click="mobileOpen = false">
              🎬 หนัง
            </NuxtLink>
            <NuxtLink to="/series" class="py-3.5 border-b border-gray-100 text-gray-800 font-medium" @click="mobileOpen = false">
              📺 ซีรีส์
            </NuxtLink>
            <NuxtLink to="/movies?sort=popularity" class="py-3.5 border-b border-gray-100 text-gray-800 font-medium" @click="mobileOpen = false">
              🔥 ยอดนิยม
            </NuxtLink>
            <NuxtLink to="/reviews" class="py-3.5 border-b border-gray-100 text-gray-800 font-medium" @click="mobileOpen = false">
              ✍️ รีวิวล่าสุด
            </NuxtLink>
            <NuxtLink to="/upcoming" class="py-3.5 border-b border-gray-100 text-gray-800 font-medium" @click="mobileOpen = false">
              🗓️ เข้าฉายเร็ว ๆ นี้
            </NuxtLink>
            <NuxtLink to="/lists" class="py-3.5 border-b border-gray-100 text-gray-800 font-medium" @click="mobileOpen = false">
              🏆 แนะนำหนังและซีรีส์
            </NuxtLink>
            <NuxtLink to="/news" class="py-3.5 border-b border-gray-100 text-gray-800 font-medium" @click="mobileOpen = false">
              📰 ข่าวหนังและซีรีส์
            </NuxtLink>
            <NuxtLink to="/clips" class="py-3.5 border-b border-gray-100 text-gray-800 font-medium" @click="mobileOpen = false">
              ▶️ คลิปจากติดจอ
            </NuxtLink>
          </nav>

          <!-- Auth -->
          <div>
            <template v-if="auth.isAuthenticated">
              <NuxtLink :to="`/u/${auth.user?.username}`" class="flex items-center gap-3 py-2" @click="mobileOpen = false">
                <img v-if="auth.user?.avatarUrl" :src="auth.user.avatarUrl" class="w-10 h-10 rounded-full" />
                <div v-else class="w-10 h-10 rounded-full bg-brand-500 text-white flex items-center justify-center font-bold">
                  {{ auth.user?.displayName?.[0]?.toUpperCase() }}
                </div>
                <div class="leading-tight">
                  <p class="font-semibold text-gray-800">{{ auth.user?.displayName }}</p>
                  <p class="text-xs text-gray-500">ดูโปรไฟล์</p>
                </div>
              </NuxtLink>
              <NuxtLink to="/watchlist" class="block py-3.5 border-t border-gray-100 text-gray-800" @click="mobileOpen = false">
                ⭐ Watchlist
              </NuxtLink>
              <NuxtLink to="/account" class="block py-3.5 border-t border-gray-100 text-gray-800" @click="mobileOpen = false">
                ⚙️ ตั้งค่าบัญชี
              </NuxtLink>
              <NuxtLink v-if="auth.isModerator" to="/admin" class="block py-3.5 border-t border-gray-100 text-gray-800" @click="mobileOpen = false">
                ⚙️ ระบบหลังบ้าน (Admin)
              </NuxtLink>
              <button @click="doLogout" class="block w-full text-left py-3.5 border-t border-gray-100 text-red-600">
                ออกจากระบบ
              </button>
            </template>
            <template v-else>
              <div class="grid grid-cols-2 gap-2">
                <NuxtLink to="/auth/login" class="btn-outline justify-center py-3" @click="mobileOpen = false">เข้าสู่ระบบ</NuxtLink>
                <NuxtLink to="/auth/register" class="btn-primary justify-center py-3" @click="mobileOpen = false">สมัคร</NuxtLink>
              </div>
            </template>
          </div>
        </div>
      </div>
    </Transition>
  </header>
</template>
