/* Internationalisation. English is the base; every other language is merged in
   from i18n-data.js. The active language follows the device language by default,
   or an explicit choice from Settings → Appearance → Language.

   Strings added in the redesign are listed here in English; the 13 Indian
   language tables in i18n-data.js cover the original string set, and any key
   missing from a table falls back to English below. */
(function () {
  var STR = {
    en: {
      'app.name': 'Saathi',

      'nav.chat': 'Chat',
      'nav.chats': 'Chats',
      'nav.settings': 'Settings',
      'nav.newChat': 'New chat',
      'nav.rename': 'Rename',
      'nav.delete': 'Delete',
      'nav.share': 'Share',
      'nav.export': 'Export chats',
      'nav.loadMore': 'Load more',
      'nav.options': 'Options',

      'time.now': 'now',
      'time.today': 'Today',
      'time.yesterday': 'Yesterday',
      'time.earlier': 'Earlier',

      'chat.placeholder': 'Message Saathi…',
      'chat.placeholderNoProvider': 'Add a provider to start chatting…',
      'chat.send': 'Send',
      'chat.stop': 'Stop',
      'chat.regenerate': 'Regenerate',
      'chat.edit': 'Edit',
      'chat.copy': 'Copy',
      'chat.emptyTitle': 'How can I help?',
      'chat.emptyHint': 'Add a provider in Settings, then ask anything. Your chats stay in this device.',
      'chat.attach': 'Attach file',
      'chat.attachUnsupported': 'Only images and text files can be attached',
      'chat.visionHint': 'This model may not accept images',
      'chat.search': 'Search chats',
      'chat.noResults': 'No chats match that search.',
      'chat.noChats': 'No conversations yet. The first one you start will appear here.',
      'chat.listHint': 'Every conversation stays on this device. Open one to pick up where you left off.',
      'chat.startTitle': 'Start the conversation',
      'chat.startHint': 'Ask anything below. Attach an image or a text file and it goes with your message.',
      'chat.messages': 'messages',
      'chat.versions': 'versions',
      'chat.versionsKept': '{n} versions kept · switch back any time',
      'chat.composerHint': 'Enter to send · Shift + Enter for a new line',
      'chat.prevVersion': 'Previous version',
      'chat.nextVersion': 'Next version',

      'msg.you': 'You',
      'msg.assistant': 'Saathi',

      'welcome.greeting': 'Good evening, ',
      'welcome.name': 'Suryanarayan',
      'welcome.sub': 'Saathi keeps every conversation on this device. Connect one provider and it is ready — your key is sent only to the endpoint you choose.',
      'welcome.noProvider': 'No provider connected',
      'welcome.noProviderSub': 'Add a key for OpenAI, Anthropic, Gemini, Groq or any OpenAI-compatible endpoint.',
      'welcome.addProvider': 'Add provider',
      'welcome.sugg1': 'Explain a slow query',
      'welcome.sugg1Sub': 'Paste the plan, get the fix',
      'welcome.sugg2': 'Draft a policy',
      'welcome.sugg2Sub': 'Leave, expenses, onboarding',
      'welcome.sugg3': 'Summarise a document',
      'welcome.sugg3Sub': 'Drop in a PDF or plain notes',
      'welcome.sugg4': 'Translate to हिन्दी',
      'welcome.sugg4Sub': '14 Indian languages built in',

      'settings.providers': 'Providers',
      'settings.providersSub': 'Add API keys and endpoints',
      'settings.models': 'Models',
      'settings.modelsSub': 'Choose the default model',
      'settings.systemPrompt': 'System prompt',
      'settings.systemPromptSub': 'Instructions applied to every chat',
      'settings.appearance': 'Appearance',
      'settings.appearanceSub': 'Theme, accent and text size',
      'settings.language': 'Language',
      'settings.languageSub': 'App display language',
      'settings.clearChats': 'Clear all chats',
      'settings.clearChatsSub': 'Delete every conversation on this device',

      'providers.title': 'Providers',
      'providers.add': 'Add provider',
      'providers.added': 'Provider added',
      'providers.none': 'No providers yet. Add one to start chatting.',
      'providers.pageHint': 'Requests go straight from this browser to the endpoint you configure. Keys stay on this device.',
      'providers.type': 'Provider type',
      'providers.name': 'Display name',
      'providers.baseUrl': 'Base URL',
      'providers.apiKey': 'API key',
      'providers.apiKeyPlaceholder': 'Paste the key',
      'providers.reveal': 'Show',
      'providers.hide': 'Hide',
      'providers.keyStored': 'Stored in this browser only.',
      'providers.keyMissing': 'No key yet — this provider cannot be used.',
      'providers.connected': 'Connected',
      'providers.needsKey': 'Needs a key',
      'providers.connection': 'Connection',
      'providers.connectionSub': 'Requests go straight from this browser to the endpoint. The key stays on this device.',
      'providers.modelsTitle': 'Models',
      'providers.modelsSub': 'Pulled live from the endpoint. Pick the default here.',
      'providers.default': 'Default',
      'providers.vision': 'Vision',
      'providers.protocol': 'Protocol',
      'providers.protocolSub': 'How requests are framed for this endpoint.',
      'providers.protoOpenai': 'OpenAI-compatible',
      'providers.protoAnthropic': 'Anthropic',
      'providers.protoGoogle': 'Google',
      'providers.autosave': 'Changes save as you type · delete this provider from the ⋯ menu',
      'providers.deleteProvider': 'Delete provider',
      'providers.fetchModels': 'Fetch models',
      'providers.fetching': 'Fetching…',
      'providers.models': 'models',
      'providers.modelsFound': 'models found',
      'providers.noModels': 'No models returned',

      'models.title': 'Models',
      'models.choose': 'Choose model',

      'appearance.title': 'Appearance',
      'appearance.sub': 'Theme, accent and text size apply everywhere. Language follows your device until you pick one.',
      'appearance.theme': 'Theme',
      'appearance.themeSystem': 'System',
      'appearance.themeLight': 'Light',
      'appearance.themeDark': 'Dark',
      'appearance.accent': 'Accent colour',
      'appearance.fontSize': 'Text size',

      'language.title': 'Language',
      'language.system': 'System default',
      'language.hint': 'English plus 13 Indian languages.',
      'language.followSystem': 'Follow system',

      'prompt.hint': 'This is sent to the model before your messages.',
      'prompt.placeholder': 'You are Saathi, a concise assistant…',

      'prefs.data': 'Data & storage',
      'data.hint': 'Everything Saathi knows about you lives in this browser.',
      'data.storage': 'What is stored',
      'data.chatsStored': 'Conversations',
      'data.messagesStored': 'Messages',
      'data.providersStored': 'Providers',
      'data.localNote': 'Clearing your browser data deletes all of this. Export first if you want a copy.',
      'data.dangerZone': 'Danger zone',

      'export.title': 'Export chats',
      'export.hint': 'Pick the conversations to save. You get a single JSON file with the full message history — nothing is uploaded anywhere.',
      'export.hintShort': 'Save your chats as a JSON file',
      'export.action': 'Export',
      'export.empty': 'Select at least one chat',
      'export.selectAll': 'Select all',
      'export.chats': 'chats',
      'export.newest': 'Newest first',
      'export.selected': 'selected',
      'export.done': 'Exported',

      'edit.title': 'Edit message',
      'common.save': 'Save',
      'common.cancel': 'Cancel',
      'common.delete': 'Delete',
      'common.confirm': 'Confirm',
      'common.back': 'Back',
      'common.remove': 'Remove',

      'confirm.deleteChat': 'Delete this chat?',
      'confirm.deleteProvider': 'Delete this provider?',
      'confirm.clearChats': 'Delete all chats?',

      'toast.copied': 'Copied',
      'toast.saved': 'Saved',
      'toast.modelSet': 'Model set to',

      'error.title': 'Error',
      'error.noProvider': 'Add a provider first',
      'error.noModel': 'Choose a model first',
      'error.noKey': 'Add an API key for this provider',

      'about.madeByPrefix': 'Made by',
      'about.madeBy': 'Made by Suryanarayan Panda'
    }
  };

  if (window.SAATHI_I18N_EXTRA) {
    for (var code in window.SAATHI_I18N_EXTRA) {
      if (Object.prototype.hasOwnProperty.call(window.SAATHI_I18N_EXTRA, code)) {
        STR[code] = Object.assign({}, STR.en, window.SAATHI_I18N_EXTRA[code]);
      }
    }
  }

  var lang = 'en';
  function t(key) {
    var dict = STR[lang] || {};
    if (dict[key] != null && dict[key] !== '') return dict[key];
    var en = STR.en;
    return en[key] != null ? en[key] : key;
  }
  function setLanguage(code) { lang = code || 'en'; }
  function register(code, dict) { STR[code] = Object.assign({}, STR.en, dict); }

  window.SaathiI18n = { t: t, setLanguage: setLanguage, register: register, STR: STR };
})();
