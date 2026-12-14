<template>
  <v-tooltip :disabled="!isLastMfa()" location="top">
    <template #activator="{ props }">
      <!-- aria-disabled leaves the button focusable and hoverable so its tooltip can say why removal is blocked -->
      <v-btn v-bind="props" :aria-disabled="isLastMfa()" color="error" variant="outlined" @click="remove(mfaId, keyId)">
        {{ $t('global.button.remove') }}
      </v-btn>
    </template>

    {{ $t('2sv.remove.dontRemoveLastOne') }}
  </v-tooltip>
</template>

<script>
import { isLastMfa, remove, removeWebauthn } from '@/global/mfa'

export default {
  props: {
    keyId: {
      type: String,
      required: false,
      default: '',
    },
    mfaId: {
      type: String,
      required: true,
    },
  },
  methods: {
    isLastMfa,
    // the click still arrives on an aria-disabled button, so it has to be turned away here
    async remove(mfaId, keyId) {
      if (isLastMfa() || !confirm(this.$t('global.areYouSure'))) {
        return
      }

      if (keyId) {
        await removeWebauthn(mfaId, keyId)
      } else {
        await remove(mfaId)
      }

      this.$router.go() // needs to result in a page reload since the password expiration is affected by the absence or presence of an mfa.
    },
  },
}
</script>

<style scoped>
/* matches vuetify's own .v-btn--disabled opacity; we can't use the disabled prop because it
   also sets pointer-events: none, which would suppress the tooltip explaining the block */
.v-btn[aria-disabled='true'] {
  cursor: default;
  opacity: 0.26;
}
</style>
