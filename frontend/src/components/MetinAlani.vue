<script setup>
defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  inputmode: { type: String, default: undefined },
  type: { type: String, default: 'text' },
  autocomplete: { type: String, default: undefined },
  maxlength: { type: [String, Number], default: undefined },
})
defineEmits(['update:modelValue'])
</script>

<template>
  <div class="relative min-w-0 flex-1">
    <input
      :value="modelValue"
      :type="type"
      :inputmode="inputmode"
      :placeholder="placeholder"
      :autocomplete="autocomplete"
      :maxlength="maxlength"
      class="w-full rounded-xl border border-cizgi bg-yuzey py-2.5 pl-3 pr-10"
      @input="$emit('update:modelValue', $event.target.value)"
    />
    <button
      v-if="modelValue"
      type="button"
      class="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-lg leading-none text-soluk active:bg-zemin"
      aria-label="Temizle"
      @click="$emit('update:modelValue', '')"
    >
      ×
    </button>
  </div>
</template>
