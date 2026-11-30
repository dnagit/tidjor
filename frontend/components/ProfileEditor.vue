<script setup lang="ts">
// แก้ชื่อที่แสดง แนะนำตัว และรูปโปรไฟล์ (หน้าตั้งค่าบัญชี)
const auth = useAuthStore();
const api = useApi();
const config = useRuntimeConfig();
const NAME_MAX = 40;
const BIO_MAX = 200;

const name = ref(auth.user?.displayName || '');
const bio = ref(auth.user?.bio || '');
const saving = ref(false);
const uploading = ref(false);
const message = ref('');
const error = ref('');
const fileInput = ref<HTMLInputElement>();

const ERRORS: Record<string, string> = {
  invalid_name: `ชื่อต้องยาว 2–${NAME_MAX} ตัวอักษร`,
  reserved_name: 'ชื่อนี้สงวนไว้สำหรับทีมงาน ลองใช้ชื่ออื่น',
  bio_too_long: `แนะนำตัวยาวได้ไม่เกิน ${BIO_MAX} ตัวอักษร`,
  invalid_image: 'ไฟล์นี้ใช้ไม่ได้ เลือกรูป JPG, PNG หรือ WebP',
  no_file: 'ไม่พบไฟล์รูป',
  LIMIT_FILE_SIZE: 'รูปใหญ่เกินไป',
};
const fail = (e: any) => { error.value = ERRORS[e?.data?.error] || 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง'; };
const changed = computed(() => name.value.trim() !== (auth.user?.displayName || '') || bio.value.trim() !== (auth.user?.bio || ''));
const bioLeft = computed(() => BIO_MAX - [...bio.value.trim()].length);

function apply(u: any, text: string) {
  if (auth.user) { Object.assign(auth.user, { displayName: u.displayName, bio: u.bio, avatarUrl: u.avatarUrl }); }
  message.value = text;
}
async function save() {
  error.value = ''; message.value = '';
  saving.value = true;
  try {
    // ส่งเฉพาะช่องที่แก้
    const body: Record<string, string> = {};
    if (name.value.trim() !== auth.user?.displayName) { body.displayName = name.value; }
    if (bio.value.trim() !== (auth.user?.bio || '')) { body.bio = bio.value; }
    const u = await api.patch<any>('/api/users/me', body);
    apply(u, 'บันทึกแล้ว');
    name.value = u.displayName;
    bio.value = u.bio || '';
    track('edit_profile', { field: 'info' });
  } catch (e) { fail(e); } finally { saving.value = false; }
}

// ย่อในเครื่องก่อนส่ง (รูปจากมือถือใหญ่เกิน) ตัดกลางเป็นสี่เหลี่ยมจัตุรัส
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = Math.min(512, side);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, c.width, c.height);
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('invalid'))), 'image/jpeg', 0.9));
  } finally { URL.revokeObjectURL(url); }
}
async function pick(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) { return; }
  error.value = ''; message.value = '';
  uploading.value = true;
  try {
    let blob: Blob;
    try { blob = await shrink(file); } catch { throw { data: { error: 'invalid_image' } }; }
    const send = () => {
      const fd = new FormData();
      fd.append('image', blob, 'avatar.jpg');
      return $fetch<any>('/api/users/me/avatar', { baseURL: config.public.apiBase, method: 'POST', credentials: 'include', headers: { Authorization: `Bearer ${auth.accessToken}` }, body: fd });
    };
    let u: any;
    try { u = await send(); } catch (err: any) {
      if (err?.statusCode === 401 && await auth.refresh()) { u = await send(); } else { throw err; }
    }
    apply(u, 'เปลี่ยนรูปแล้ว');
    track('edit_profile', { field: 'avatar' });
  } catch (err) { fail(err); } finally { uploading.value = false; }
}
async function removePhoto() {
  error.value = ''; message.value = '';
  uploading.value = true;
  try { apply(await api.delete<any>('/api/users/me/avatar'), 'ลบรูปแล้ว'); } catch (e) { fail(e); } finally { uploading.value = false; }
}
</script>

<template>
  <section class="card p-5">
    <h2 class="font-bold mb-4">โปรไฟล์</h2>

    <div class="flex items-center gap-4 mb-5">
      <img v-if="auth.user?.avatarUrl" :src="auth.user.avatarUrl" alt="รูปโปรไฟล์" width="80" height="80" class="w-20 h-20 rounded-full object-cover shrink-0" />
      <span v-else class="w-20 h-20 rounded-full bg-brand-500 text-ink flex items-center justify-center text-3xl font-bold shrink-0">{{ auth.user?.displayName?.[0]?.toUpperCase() }}</span>
      <div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-outline text-sm" :disabled="uploading" @click="fileInput?.click()">{{ uploading ? 'กำลังบันทึก...' : auth.user?.avatarUrl ? 'เปลี่ยนรูป' : 'เพิ่มรูป' }}</button>
          <button v-if="auth.user?.avatarUrl" type="button" class="btn-ghost text-sm text-red-600" :disabled="uploading" @click="removePhoto">ลบรูป</button>
        </div>
        <p class="text-xs text-gray-500 mt-1.5">JPG, PNG หรือ WebP ระบบตัดเป็นสี่เหลี่ยมจัตุรัสให้</p>
        <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" aria-label="เลือกรูปโปรไฟล์" @change="pick" />
      </div>
    </div>

    <form class="space-y-4" @submit.prevent="save">
      <label class="block text-sm font-medium">
        ชื่อที่แสดง
        <input v-model="name" class="input mt-1" :maxlength="NAME_MAX" required autocomplete="nickname" />
      </label>
      <label class="block text-sm font-medium">
        แนะนำตัว <span class="font-normal text-gray-500">(ไม่บังคับ)</span>
        <textarea v-model="bio" rows="3" class="input mt-1" placeholder="เช่น ชอบหนังสยองขวัญและซีรีส์เกาหลี" />
        <span class="block text-right text-xs font-normal mt-1" :class="bioLeft < 0 ? 'text-red-600' : 'text-gray-500'">เหลือ {{ bioLeft }} ตัวอักษร</span>
      </label>
      <div class="flex flex-wrap items-center gap-3">
        <button type="submit" class="btn-primary text-sm" :disabled="saving || !changed || bioLeft < 0 || name.trim().length < 2">{{ saving ? 'กำลังบันทึก...' : 'บันทึก' }}</button>
        <p aria-live="polite" class="text-sm" :class="error ? 'text-red-600' : 'text-emerald-700'">{{ error || message }}</p>
      </div>
    </form>
  </section>
</template>
