<script lang="ts">
import DefaultChatShell from "./DefaultChatShell.svelte";
</script>

<!-- 沉浸双栏聚焦壳：桌面端也将左侧房间栏折叠为按需抽屉，零业务逻辑重复 -->
<DefaultChatShell forceSplitLayout={true} />
