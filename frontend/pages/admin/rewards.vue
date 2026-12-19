<script setup lang="ts">
// เหรียญติดจอ (เฉพาะ Admin): ของรางวัล + อนุมัติการแลก + ปรับเหรียญ
definePageMeta({ layout: 'admin', middleware: ['auth', 'admin'] });
useSeoMeta({ title: 'เหรียญและของรางวัล', robots: 'noindex' });
const api = useApi();
const auth = useAuthStore();
const config = useRuntimeConfig();

const status = ref<'PENDING' | 'SENT' | 'REJECTED'>('PENDING');
const { data, error, refresh } = await useAsyncData('admin-rewards', () => api.get<any>(`/api/rewards/admin/overview?status=${status.value}`), { watch: [status] });
const TABS = [{ k: 'PENDING', t: 'รอตรวจ' }, { k: 'SENT', t: 'ส่งแล้ว' }, { k: 'REJECTED', t: 'ไม่อนุมัติ' }] as const;
const TYPES: Record<string, string> = { READ: 'อ่าน', RATE: 'ให้คะแนน', COMMENT: 'คอมเมนต์', REVIEW: 'รีวิว' };
const when = (d: string) => new Date(d).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });

// ---------- อนุมัติ ----------
const messages = reactive<Record<string, string>>({});
const busy = ref('');
async function handle(r: any, to: 'SENT' | 'REJECTED') {
  const message = (messages[r.id] || '').trim();
  if (to === 'REJECTED' && !message) return alert('กรุณากรอกเหตุผลที่ไม่อนุมัติ (ผู้ใช้จะเห็นข้อความนี้)');
  if (!confirm(to === 'SENT' ? `ยืนยันว่าส่ง "${r.rewardTitle}" ให้ ${r.user.displayName} แล้ว?` : `ไม่อนุมัติ และคืน ${r.cost} เหรียญให้ ${r.user.displayName}?`)) return;
  busy.value = r.id;
  try { await api.patch(`/api/rewards/admin/redemptions/${r.id}`, { status: to, message }); } catch (e) { alert(coinError(e)); }
  busy.value = '';
  await refresh();
}

// ---------- ของรางวัล ----------
const blank = () => ({ id: '', title: '', description: '', imageUrl: '', cost: 1000, stock: 1, perUser: 1, needsAddress: false, isActive: false });
const edit = ref<any>(null);
const saving = ref(false);
async function save() {
  saving.value = true;
  const { id, title, description, imageUrl, cost, stock, perUser, needsAddress, isActive } = edit.value;
  const body = { title, description, imageUrl, cost, stock, perUser, needsAddress, isActive };
  try {
    if (id) await api.patch(`/api/rewards/admin/items/${id}`, body); else await api.post('/api/rewards/admin/items', body);
    edit.value = null;
    await refresh();
  } catch (e) { alert(coinError(e)); } finally { saving.value = false; }
}
const uploading = ref(false);
async function upload(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  uploading.value = true;
  const fd = new FormData();
  fd.append('image', file);
  fd.append('type', 'backdrop');
  try {
    const r = await $fetch<{ url: string }>('/api/movies/upload', {
      baseURL: config.public.apiBase, method: 'POST', credentials: 'include', headers: { Authorization: `Bearer ${auth.accessToken}` }, body: fd,
    });
    edit.value.imageUrl = r.url;
  } catch (err: any) { alert(err?.data?.error || 'อัปโหลดไม่สำเร็จ'); } finally { uploading.value = false; }
}

// ---------- ปรับเหรียญ ----------
const adj = reactive({ username: '', amount: 0, note: '' });
const adjResult = ref('');
async function adjust() {
  if (!confirm(`${adj.amount > 0 ? 'เพิ่ม' : 'หัก'} ${Math.abs(adj.amount)} เหรียญ ${adj.amount > 0 ? 'ให้' : 'จาก'} ${adj.username}?`)) return;
  adjResult.value = '';
  try {
    const r = await api.post<any>('/api/rewards/admin/adjust', adj);
    adjResult.value = `เรียบร้อย ยอดใช้ได้ของ ${adj.username} ตอนนี้ ${r.balance.toLocaleString()} เหรียญ`;
    adj.amount = 0;
    adj.note = '';
    await refresh();
  } catch (e) { alert(coinError(e)); }
}
</script>

<template>
  <div class="max-w-5xl">
    <h1 class="text-3xl font-bold mb-4">🎁 เหรียญและของรางวัล</h1>
    <p v-if="error" class="text-red-600">{{ error.statusCode === 403 ? 'หน้านี้เฉพาะ Admin' : 'โหลดข้อมูลไม่สำเร็จ' }}</p>

    <template v-else-if="data">
      <div class="card p-4 mb-8 text-sm" :class="data.config.public ? 'border-green-300' : 'border-amber-300'">
        <p class="font-semibold">{{ data.config.public ? '🟢 เปิดให้ผู้ใช้ทุกคนแล้ว' : '🟡 โหมดทดลอง เห็นเฉพาะทีมงาน' }}</p>
        <ul v-if="!data.config.public" class="mt-1 text-gray-600 list-disc pl-5">
          <li v-if="!data.config.turnstile">ยังไม่ได้ใส่ TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY ใน backend/.env (กันบอท จำเป็นต้องมีก่อนเปิด)</li>
          <li v-if="!data.config.flag">ยังไม่ได้ตั้ง REWARDS_ENABLED=1 ใน backend/.env</li>
        </ul>
        <p class="mt-1 text-gray-600">เหรียญคงค้างของผู้ใช้ทั้งหมด {{ data.outstanding.toLocaleString() }} เหรียญ · <NuxtLink to="/rewards" class="text-brand-600 underline">ดูหน้าผู้ใช้และกติกา</NuxtLink></p>
      </div>

      <section class="mb-10">
        <div class="flex flex-wrap items-center gap-2 mb-4">
          <h2 class="text-xl font-bold mr-3">คำขอแลก<span v-if="data.pending"> (รอตรวจ {{ data.pending }})</span></h2>
          <button v-for="t in TABS" :key="t.k" type="button" class="btn-outline text-sm" :class="status === t.k && 'bg-brand-50 border-brand-300'" :aria-pressed="status === t.k" @click="status = t.k">{{ t.t }}</button>
        </div>
        <p v-if="!data.redemptions.length" class="text-gray-500">ไม่มีรายการ</p>
        <div v-for="r in data.redemptions" :key="r.id" class="card p-4 mb-3 text-sm">
          <div class="flex flex-wrap gap-x-3 gap-y-1 items-baseline">
            <b class="text-base">{{ r.rewardTitle }}</b><span>{{ r.cost.toLocaleString() }} เหรียญ</span>
            <span class="text-gray-500 ml-auto">{{ when(r.createdAt) }}</span>
          </div>
          <p class="mt-1">
            <NuxtLink :to="`/u/${r.user.username}`" target="_blank" class="text-brand-600 underline">{{ r.user.displayName }}</NuxtLink>
            <span class="text-gray-500"> @{{ r.user.username }} · สมัคร {{ when(r.user.createdAt) }}</span><b v-if="r.user.isBanned" class="text-red-600"> · ถูกแบน</b>
          </p>
          <p v-if="r.contact" class="mt-1">{{ r.contact.name }} · {{ r.contact.phone }}<template v-if="r.contact.address"> · {{ r.contact.address }}</template></p>
          <p class="mt-1 text-gray-600">เหรียญ 60 วันล่าสุด: {{ Object.entries(r.risk.by).map(([k, v]) => `${TYPES[k] || k} ${v}`).join(' · ') || 'ไม่มี' }}</p>
          <ul v-if="r.risk.flags.length" class="mt-2 rounded-lg bg-red-50 text-red-800 p-2 pl-6 list-disc"><li v-for="f in r.risk.flags" :key="f">{{ f }}</li></ul>
          <p v-if="r.message" class="mt-2 text-gray-700 whitespace-pre-line">ข้อความถึงผู้ใช้: {{ r.message }}</p>
          <div v-if="r.status === 'PENDING'" class="mt-3">
            <textarea v-model="messages[r.id]" rows="2" maxlength="1000" class="input mb-2" aria-label="ข้อความถึงผู้ใช้" placeholder="ข้อความถึงผู้ใช้ เช่น รหัสบัตร เลขพัสดุ หรือเหตุผลที่ไม่อนุมัติ" />
            <button type="button" class="btn-primary text-sm mr-2" :disabled="busy === r.id" @click="handle(r, 'SENT')">ส่งของแล้ว</button>
            <button type="button" class="btn-outline text-sm" :disabled="busy === r.id" @click="handle(r, 'REJECTED')">ไม่อนุมัติ คืนเหรียญ</button>
          </div>
        </div>
      </section>

      <section class="mb-10">
        <div class="flex items-center gap-3 mb-4">
          <h2 class="text-xl font-bold">ของรางวัล</h2>
          <button type="button" class="btn-primary text-sm" @click="edit = blank()">+ เพิ่มของรางวัล</button>
        </div>
        <form v-if="edit" class="card p-4 mb-4 grid sm:grid-cols-3 gap-3 text-sm" @submit.prevent="save">
          <label class="sm:col-span-3">ชื่อ<input v-model="edit.title" class="input mt-1" required maxlength="120" /></label>
          <label class="sm:col-span-3">รายละเอียด<textarea v-model="edit.description" rows="2" maxlength="1000" class="input mt-1" /></label>
          <label>ใช้กี่เหรียญ<input v-model.number="edit.cost" type="number" min="1" class="input mt-1" required /></label>
          <label>จำนวนที่มี<input v-model.number="edit.stock" type="number" min="0" class="input mt-1" required /></label>
          <label>แลกได้กี่ครั้งต่อคน<input v-model.number="edit.perUser" type="number" min="1" class="input mt-1" required /></label>
          <label class="sm:col-span-2">ลิงก์รูป<input v-model="edit.imageUrl" class="input mt-1" placeholder="https://..." /></label>
          <label>หรืออัปโหลดรูป<input type="file" accept="image/*" class="block mt-2" :disabled="uploading" @change="upload" /></label>
          <label class="flex gap-2 items-center"><input v-model="edit.needsAddress" type="checkbox" />ต้องส่งทางไปรษณีย์ (ขอที่อยู่)</label>
          <label class="flex gap-2 items-center"><input v-model="edit.isActive" type="checkbox" />แสดงให้แลกได้</label>
          <div class="sm:col-span-3 flex gap-2">
            <button type="submit" class="btn-primary text-sm" :disabled="saving || uploading">{{ saving ? 'กำลังบันทึก...' : 'บันทึก' }}</button>
            <button type="button" class="btn-outline text-sm" @click="edit = null">ยกเลิก</button>
          </div>
        </form>
        <p v-if="!data.rewards.length" class="text-gray-500">ยังไม่มีของรางวัล</p>
        <div v-for="i in data.rewards" :key="i.id" class="card p-3 mb-2 flex items-center gap-3 text-sm">
          <img v-if="i.imageUrl" :src="i.imageUrl" alt="" class="w-14 h-14 rounded object-cover" />
          <div class="flex-1 min-w-0">
            <p class="font-semibold">{{ i.title }} <span v-if="!i.isActive" class="text-gray-500 font-normal">(ซ่อนอยู่)</span></p>
            <p class="text-gray-600">{{ i.cost.toLocaleString() }} เหรียญ · เหลือ {{ i.stock }} · แลกแล้ว {{ i._count.redemptions }}</p>
          </div>
          <button type="button" class="btn-outline text-sm" @click="edit = { ...i, description: i.description || '', imageUrl: i.imageUrl || '' }">แก้ไข</button>
        </div>
      </section>

      <section>
        <h2 class="text-xl font-bold mb-1">ปรับเหรียญเอง</h2>
        <p class="text-sm text-gray-600 mb-3">สำหรับกิจกรรมพิเศษ หรือหักเหรียญที่ได้จากบอท (ใส่เลขติดลบ) ผู้ใช้เห็นเหตุผลในประวัติ</p>
        <form class="card p-4 grid sm:grid-cols-[1fr_8rem_2fr_auto] gap-3 items-end text-sm" @submit.prevent="adjust">
          <label>username<input v-model="adj.username" class="input mt-1" required /></label>
          <label>จำนวน<input v-model.number="adj.amount" type="number" class="input mt-1" required /></label>
          <label>เหตุผล<input v-model="adj.note" class="input mt-1" required maxlength="200" /></label>
          <button type="submit" class="btn-primary text-sm" :disabled="!adj.amount">บันทึก</button>
        </form>
        <p v-if="adjResult" class="text-sm text-green-700 mt-2" role="status">{{ adjResult }}</p>
      </section>
    </template>
  </div>
</template>
