window.__ModuleLoader__.load({
  id: '@local/everything-mcp',
  factory(require) {
    const PACKAGE_NAME = '@local/everything-mcp';
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;
    const NS = 'everythingUi';
    const ACTION_URL = '/everything-mcp/actions';
    const WEBSITE_URL = 'https://www.voidtools.com/';
    const DOWNLOAD_URL = 'https://www.voidtools.com/downloads/';
    // Auto-poll only while the local Windows status still needs attention (missing or stopped).
    const POLL_INTERVAL_MS = 8000;
    const COPY_RESET_MS = 2000;
    // Must stay in sync with the winget arguments used by the Host install action.
    const WINGET_COMMAND = 'winget install --id voidtools.Everything --exact --source winget --accept-package-agreements --accept-source-agreements --silent --disable-interactivity';

    const zh = {
      settingsNav: 'Everything 搜索',
      settingsTitle: 'Everything 搜索',
      settingsDesc: '管理 Everything 的安装与运行状态。搜索工具通过本机 Everything 索引查找文件。',
      panelTitle: 'Everything 环境',
      panelDesc: '搜索工具依赖本机的 Everything。安装并运行后即可检索全部已索引磁盘的文件名。',
      checking: '正在检测 Everything…',
      checkFailed: '检测失败',
      recheck: '重新检测',
      runningTitle: 'Everything 运行中',
      runningDesc: '索引已就绪，可以直接使用 mcp__everything__search 搜索文件。',
      stoppedTitle: 'Everything 已安装，但未运行',
      stoppedDesc: '启动 Everything 后即可搜索。',
      missingTitle: '未检测到 Everything',
      missingDesc: '还没安装 Everything，或它不在标准目录。可以一键安装，或前往官网下载页。',
      missingCustom: '如果已安装在自定义目录，请设置环境变量 EVERYTHING_EXE_PATH 并重启 DSH 后重新检测。',
      unsupportedTitle: '当前系统不是 Windows',
      unsupportedDesc: 'Everything 插件仅支持 Windows 10 / 11。',
      install: '一键安装 Everything',
      installing: '正在通过 winget 安装，可能出现 UAC 提示…',
      installConfirm: '将通过 winget 从官方源安装 voidtools.Everything，过程中可能出现 Windows UAC 权限提示。是否继续？',
      confirmInstall: '确认安装',
      cancel: '取消',
      downloadInstaller: '一键下载安装包',
      downloading: '正在下载安装包…',
      downloadNote: '安装包会下载到 {path}',
      start: '启动 Everything',
      starting: '正在启动 Everything…',
      openWebsite: '打开官网',
      openDownload: '官网下载页',
      installDone: 'Everything 安装完成。',
      alreadyInstalled: 'Everything 已经安装。',
      downloadDone: '安装包下载完成。',
      startDone: '已启动 Everything。',
      actionDone: '操作已完成。',
      operationFailed: '操作失败。',
      wingetMissing: '未找到 winget，请使用官网下载页。',
      wingetFailed: 'winget 操作失败，请展开技术详情查看原因，或改用官网下载页。',
      busy: '另一个 Everything 操作正在进行，请稍候再试。',
      startFailed: 'Everything 已启动，但暂时还检测不到它的索引，请稍后重新检测。',
      localOnly: '安装、下载、启动和复制 winget 命令只能在运行 DSH 的本机上进行。',
      downloadFiles: '已下载文件',
      downloadDir: '下载目录',
      technicalDetails: '技术详情',
      copyCommand: '复制 winget 命令',
      copied: '已复制',
      copyFailed: '复制失败，请检查剪贴板权限后重试。',
      errNotInstalled: '尚未安装 Everything。',
      errSpawnFailed: '无法启动 Everything。',
      errForbidden: '请求被拒绝：只有当前 DSH 页面可以执行 Everything 操作。',
      errUnauthorized: '请先登录 DSH，再使用 Everything 操作。',
      errBadHost: '请求被拒绝：主机地址校验未通过。',
      errUnsupportedMediaType: '请求被拒绝：不支持该请求格式。',
      errPayloadTooLarge: '请求被拒绝：请求内容过大。',
      errInvalidJson: '请求被拒绝：请求内容不是有效的 JSON。',
      errInvalidAction: '请求了未知的操作。',
      errMethodNotAllowed: '不支持该请求方法。',
      errInternal: '本机 Everything 辅助服务发生意外错误。',
      errNetwork: '无法连接本机 Everything 辅助服务，请确认 DSH 仍在运行后重试。',
      errHttp: '本机 Everything 辅助服务返回错误（HTTP {status}）。',
      errInvalidResponse: '本机 Everything 辅助服务返回了无法识别的响应。',
      errVerifyFailed: 'winget 报告安装成功，但随后未检测到 Everything。请展开技术详情查看 winget 输出，或改用官网下载页安装。',
      errDownloadEmpty: 'winget 报告下载成功，但下载目录中没有出现新的安装包文件。请展开技术详情查看 winget 输出，或改用官网下载页。'
    };

    const en = {
      settingsNav: 'Everything search',
      settingsTitle: 'Everything search',
      settingsDesc: 'Manage the installation and status of Everything. Search tools use the local Everything index.',
      panelTitle: 'Everything environment',
      panelDesc: 'Search tools rely on the local Everything app. Install and start it to search filenames on every indexed drive.',
      checking: 'Checking Everything…',
      checkFailed: 'Check failed',
      recheck: 'Check again',
      runningTitle: 'Everything is running',
      runningDesc: 'The index is ready. Use mcp__everything__search to find files.',
      stoppedTitle: 'Everything is installed but not running',
      stoppedDesc: 'Start Everything to enable searching.',
      missingTitle: 'Everything was not found',
      missingDesc: 'Install Everything or download it from the official download page.',
      missingCustom: 'Installed in a custom folder? Set EVERYTHING_EXE_PATH, restart DSH, then check again.',
      unsupportedTitle: 'This system is not Windows',
      unsupportedDesc: 'The Everything plugin only supports Windows 10 / 11.',
      install: 'Install Everything',
      installing: 'Installing through winget. A UAC prompt may appear…',
      installConfirm: 'This installs voidtools.Everything from the official winget source. Windows may show a UAC prompt. Continue?',
      confirmInstall: 'Confirm install',
      cancel: 'Cancel',
      downloadInstaller: 'Download installer',
      downloading: 'Downloading the installer…',
      downloadNote: 'The installer is saved under {path}',
      start: 'Start Everything',
      starting: 'Starting Everything…',
      openWebsite: 'Official website',
      openDownload: 'Official download page',
      installDone: 'Everything installation finished.',
      alreadyInstalled: 'Everything is already installed.',
      downloadDone: 'The installer has been downloaded.',
      startDone: 'Everything was started.',
      actionDone: 'Done.',
      operationFailed: 'The operation failed.',
      wingetMissing: 'winget was not found. Use the official download page instead.',
      wingetFailed: 'winget failed. Open the technical details for the cause, or use the official download page.',
      busy: 'Another Everything operation is still running. Wait for it to finish and try again.',
      startFailed: 'Everything was launched, but its index is not reachable yet. Check again in a moment.',
      localOnly: 'Install, download, start, and copying the winget command are only available on the machine running DSH.',
      downloadFiles: 'Downloaded files',
      downloadDir: 'Download directory',
      technicalDetails: 'Technical details',
      copyCommand: 'Copy winget command',
      copied: 'Copied',
      copyFailed: 'Could not copy the command. Check clipboard permissions and try again.',
      errNotInstalled: 'Everything is not installed yet.',
      errSpawnFailed: 'Could not start Everything.',
      errForbidden: 'The request was rejected. Only this DSH page may run Everything actions.',
      errUnauthorized: 'Sign in to DSH before using Everything actions.',
      errBadHost: 'The request was rejected because its host address is not valid.',
      errUnsupportedMediaType: 'The request was rejected because its format is not supported.',
      errPayloadTooLarge: 'The request was rejected because it is too large.',
      errInvalidJson: 'The request was rejected because its content is not valid.',
      errInvalidAction: 'The request named an unknown action.',
      errMethodNotAllowed: 'The request method is not supported.',
      errInternal: 'The local Everything helper hit an unexpected error.',
      errNetwork: 'Could not reach the local Everything helper. Make sure DSH is still running, then try again.',
      errHttp: 'The local Everything helper returned an error (HTTP {status}).',
      errInvalidResponse: 'The local Everything helper returned an unreadable response.',
      errVerifyFailed: 'winget reported success, but Everything was not detected afterwards. Open the technical details for the winget output, or install from the official download page.',
      errDownloadEmpty: 'winget reported success, but no new installer files appeared in the download folder. Open the technical details for the winget output, or use the official download page.'
    };

    const ja = {
      settingsNav: 'Everything 検索',
      settingsTitle: 'Everything 検索',
      settingsDesc: 'Everything のインストールと実行状態を管理します。検索ツールはローカルの Everything インデックスを使用します。',
      panelTitle: 'Everything 環境',
      panelDesc: '検索ツールはローカルの Everything に依存します。インストールして起動すると、インデックス済みのドライブのファイル名を検索できます。',
      checking: 'Everything を確認中…',
      checkFailed: '確認に失敗しました',
      recheck: '再確認',
      runningTitle: 'Everything は実行中です',
      runningDesc: 'インデックスの準備ができました。mcp__everything__search でファイルを検索できます。',
      stoppedTitle: 'Everything はインストール済みですが実行されていません',
      stoppedDesc: 'Everything を起動すると検索できるようになります。',
      missingTitle: 'Everything が見つかりません',
      missingDesc: 'Everything をインストールするか、公式ダウンロードページから入手してください。',
      missingCustom: 'カスタムフォルダーにインストールした場合は、環境変数 EVERYTHING_EXE_PATH を設定して DSH を再起動してから再確認してください。',
      unsupportedTitle: 'このシステムは Windows ではありません',
      unsupportedDesc: 'Everything プラグインは Windows 10 / 11 のみをサポートします。',
      install: 'Everything をインストール',
      installing: 'winget でインストール中です。UAC の確認が表示される場合があります…',
      installConfirm: '公式の winget ソースから voidtools.Everything をインストールします。Windows の UAC 確認が表示される場合があります。続行しますか？',
      confirmInstall: 'インストールを確認',
      cancel: 'キャンセル',
      downloadInstaller: 'インストーラーをダウンロード',
      downloading: 'インストーラーをダウンロード中…',
      downloadNote: 'インストーラーは {path} に保存されます',
      start: 'Everything を起動',
      starting: 'Everything を起動中…',
      openWebsite: '公式サイト',
      openDownload: '公式ダウンロードページ',
      installDone: 'Everything のインストールが完了しました。',
      alreadyInstalled: 'Everything はすでにインストールされています。',
      downloadDone: 'インストーラーをダウンロードしました。',
      startDone: 'Everything を起動しました。',
      actionDone: '完了しました。',
      operationFailed: '操作に失敗しました。',
      wingetMissing: 'winget が見つかりません。代わりに公式ダウンロードページを利用してください。',
      wingetFailed: 'winget の操作に失敗しました。技術的な詳細で原因を確認するか、公式ダウンロードページを利用してください。',
      busy: '別の Everything 操作が実行中です。完了してから再試行してください。',
      startFailed: 'Everything を起動しましたが、インデックスにまだ接続できません。しばらくしてから再確認してください。',
      localOnly: 'インストール、ダウンロード、起動、winget コマンドのコピーは、DSH を実行しているマシンでのみ利用できます。',
      downloadFiles: 'ダウンロード済みファイル',
      downloadDir: 'ダウンロード先',
      technicalDetails: '技術的な詳細',
      copyCommand: 'winget コマンドをコピー',
      copied: 'コピーしました',
      copyFailed: 'コピーできませんでした。クリップボードの権限を確認して再試行してください。',
      errNotInstalled: 'Everything はまだインストールされていません。',
      errSpawnFailed: 'Everything を起動できませんでした。',
      errForbidden: 'リクエストが拒否されました。Everything の操作はこの DSH ページからのみ実行できます。',
      errUnauthorized: 'Everything 操作を使用する前に DSH にサインインしてください。',
      errBadHost: 'リクエストが拒否されました。ホストアドレスが無効です。',
      errUnsupportedMediaType: 'リクエストが拒否されました。サポートされていない形式です。',
      errPayloadTooLarge: 'リクエストが拒否されました。内容が大きすぎます。',
      errInvalidJson: 'リクエストが拒否されました。内容が有効ではありません。',
      errInvalidAction: '不明な操作が指定されました。',
      errMethodNotAllowed: 'サポートされていないリクエストメソッドです。',
      errInternal: 'ローカルの Everything ヘルパーで予期しないエラーが発生しました。',
      errNetwork: 'ローカルの Everything ヘルパーに接続できません。DSH が実行中であることを確認して再試行してください。',
      errHttp: 'ローカルの Everything ヘルパーがエラーを返しました（HTTP {status}）。',
      errInvalidResponse: 'ローカルの Everything ヘルパーから解釈できない応答が返されました。',
      errVerifyFailed: 'winget は成功を報告しましたが、その後 Everything が検出されませんでした。技術的な詳細で winget の出力を確認するか、公式ダウンロードページからインストールしてください。',
      errDownloadEmpty: 'winget は成功を報告しましたが、ダウンロードフォルダーに新しいインストーラーが現れませんでした。技術的な詳細で winget の出力を確認するか、公式ダウンロードページを利用してください。'
    };

    const es = {
      settingsNav: 'Búsqueda de Everything',
      settingsTitle: 'Búsqueda de Everything',
      settingsDesc: 'Administra la instalación y el estado de Everything. Las herramientas de búsqueda usan el índice local de Everything.',
      panelTitle: 'Entorno de Everything',
      panelDesc: 'Las herramientas de búsqueda dependen de la aplicación local Everything. Instálala e iníciala para buscar nombres de archivo en todas las unidades indexadas.',
      checking: 'Comprobando Everything…',
      checkFailed: 'Error en la comprobación',
      recheck: 'Comprobar de nuevo',
      runningTitle: 'Everything está en ejecución',
      runningDesc: 'El índice está listo. Usa mcp__everything__search para buscar archivos.',
      stoppedTitle: 'Everything está instalado pero no se está ejecutando',
      stoppedDesc: 'Inicia Everything para activar la búsqueda.',
      missingTitle: 'No se encontró Everything',
      missingDesc: 'Instala Everything o descárgalo desde la página oficial de descargas.',
      missingCustom: '¿Instalado en una carpeta personalizada? Define EVERYTHING_EXE_PATH, reinicia DSH y vuelve a comprobar.',
      unsupportedTitle: 'Este sistema no es Windows',
      unsupportedDesc: 'El complemento de Everything solo es compatible con Windows 10 / 11.',
      install: 'Instalar Everything',
      installing: 'Instalando mediante winget. Puede aparecer un aviso de UAC…',
      installConfirm: 'Se instalará voidtools.Everything desde la fuente oficial de winget. Windows puede mostrar un aviso de UAC. ¿Continuar?',
      confirmInstall: 'Confirmar instalación',
      cancel: 'Cancelar',
      downloadInstaller: 'Descargar instalador',
      downloading: 'Descargando el instalador…',
      downloadNote: 'El instalador se guarda en {path}',
      start: 'Iniciar Everything',
      starting: 'Iniciando Everything…',
      openWebsite: 'Sitio oficial',
      openDownload: 'Página oficial de descargas',
      installDone: 'La instalación de Everything ha finalizado.',
      alreadyInstalled: 'Everything ya está instalado.',
      downloadDone: 'Se ha descargado el instalador.',
      startDone: 'Se ha iniciado Everything.',
      actionDone: 'Operación completada.',
      operationFailed: 'La operación ha fallado.',
      wingetMissing: 'No se encontró winget. Usa la página oficial de descargas en su lugar.',
      wingetFailed: 'winget ha fallado. Abre los detalles técnicos para ver la causa o usa la página oficial de descargas.',
      busy: 'Otra operación de Everything sigue en curso. Espera a que termine y vuelve a intentarlo.',
      startFailed: 'Everything se inició, pero su índice aún no responde. Vuelve a comprobar en unos instantes.',
      localOnly: 'Instalar, descargar, iniciar y copiar el comando de winget solo están disponibles en el equipo que ejecuta DSH.',
      downloadFiles: 'Archivos descargados',
      downloadDir: 'Directorio de descargas',
      technicalDetails: 'Detalles técnicos',
      copyCommand: 'Copiar comando de winget',
      copied: 'Copiado',
      copyFailed: 'No se pudo copiar el comando. Revisa el permiso del portapapeles y vuelve a intentarlo.',
      errNotInstalled: 'Everything aún no está instalado.',
      errSpawnFailed: 'No se pudo iniciar Everything.',
      errForbidden: 'Se rechazó la solicitud. Solo esta página de DSH puede ejecutar acciones de Everything.',
      errUnauthorized: 'Inicia sesión en DSH antes de usar las acciones de Everything.',
      errBadHost: 'Se rechazó la solicitud porque la dirección del host no es válida.',
      errUnsupportedMediaType: 'Se rechazó la solicitud porque el formato no es compatible.',
      errPayloadTooLarge: 'Se rechazó la solicitud porque es demasiado grande.',
      errInvalidJson: 'Se rechazó la solicitud porque el contenido no es válido.',
      errInvalidAction: 'La solicitud indicó una acción desconocida.',
      errMethodNotAllowed: 'No se admite el método de la solicitud.',
      errInternal: 'El asistente local de Everything encontró un error inesperado.',
      errNetwork: 'No se pudo conectar con el asistente local de Everything. Comprueba que DSH siga en ejecución y vuelve a intentarlo.',
      errHttp: 'El asistente local de Everything devolvió un error (HTTP {status}).',
      errInvalidResponse: 'El asistente local de Everything devolvió una respuesta ilegible.',
      errVerifyFailed: 'winget informó de un éxito, pero después no se detectó Everything. Abre los detalles técnicos para ver la salida de winget o instálalo desde la página oficial de descargas.',
      errDownloadEmpty: 'winget informó de un éxito, pero no aparecieron archivos de instalador nuevos en la carpeta de descargas. Abre los detalles técnicos para ver la salida de winget o usa la página oficial de descargas.'
    };

    const fr = {
      settingsNav: 'Recherche Everything',
      settingsTitle: 'Recherche Everything',
      settingsDesc: "Gérez l'installation et l'état d'Everything. Les outils de recherche utilisent l'index local d'Everything.",
      panelTitle: 'Environnement Everything',
      panelDesc: "Les outils de recherche dépendent de l'application locale Everything. Installez-la et lancez-la pour rechercher des noms de fichiers sur tous les lecteurs indexés.",
      checking: 'Vérification d’Everything…',
      checkFailed: 'Échec de la vérification',
      recheck: 'Vérifier à nouveau',
      runningTitle: 'Everything est en cours d’exécution',
      runningDesc: 'L’index est prêt. Utilisez mcp__everything__search pour rechercher des fichiers.',
      stoppedTitle: 'Everything est installé mais n’est pas en cours d’exécution',
      stoppedDesc: 'Lancez Everything pour activer la recherche.',
      missingTitle: 'Everything est introuvable',
      missingDesc: 'Installez Everything ou téléchargez-le depuis la page officielle de téléchargement.',
      missingCustom: 'Installé dans un dossier personnalisé ? Définissez EVERYTHING_EXE_PATH, redémarrez DSH, puis vérifiez à nouveau.',
      unsupportedTitle: 'Ce système n’est pas Windows',
      unsupportedDesc: 'Le plugin Everything prend uniquement en charge Windows 10 / 11.',
      install: 'Installer Everything',
      installing: 'Installation via winget. Une invite UAC peut apparaître…',
      installConfirm: 'Cette action installe voidtools.Everything depuis la source officielle winget. Windows peut afficher une invite UAC. Continuer ?',
      confirmInstall: 'Confirmer l’installation',
      cancel: 'Annuler',
      downloadInstaller: 'Télécharger le programme d’installation',
      downloading: 'Téléchargement du programme d’installation…',
      downloadNote: 'Le programme d’installation est enregistré dans {path}',
      start: 'Lancer Everything',
      starting: 'Lancement d’Everything…',
      openWebsite: 'Site officiel',
      openDownload: 'Page officielle de téléchargement',
      installDone: 'L’installation d’Everything est terminée.',
      alreadyInstalled: 'Everything est déjà installé.',
      downloadDone: 'Le programme d’installation a été téléchargé.',
      startDone: 'Everything a été lancé.',
      actionDone: 'Opération terminée.',
      operationFailed: 'L’opération a échoué.',
      wingetMissing: 'winget est introuvable. Utilisez plutôt la page officielle de téléchargement.',
      wingetFailed: 'winget a échoué. Ouvrez les détails techniques pour en connaître la cause ou utilisez la page officielle de téléchargement.',
      busy: 'Une autre opération Everything est en cours. Attendez qu’elle se termine, puis réessayez.',
      startFailed: 'Everything a été lancé, mais son index n’est pas encore accessible. Vérifiez à nouveau dans un instant.',
      localOnly: 'L’installation, le téléchargement, le lancement et la copie de la commande winget ne sont disponibles que sur la machine qui exécute DSH.',
      downloadFiles: 'Fichiers téléchargés',
      downloadDir: 'Dossier de téléchargement',
      technicalDetails: 'Détails techniques',
      copyCommand: 'Copier la commande winget',
      copied: 'Copié',
      copyFailed: 'Impossible de copier la commande. Vérifiez l’autorisation du presse-papiers, puis réessayez.',
      errNotInstalled: 'Everything n’est pas encore installé.',
      errSpawnFailed: 'Impossible de lancer Everything.',
      errForbidden: 'La requête a été rejetée. Seule cette page DSH peut exécuter des actions Everything.',
      errUnauthorized: 'Connectez-vous à DSH avant d’utiliser les actions Everything.',
      errBadHost: 'La requête a été rejetée car l’adresse d’hôte n’est pas valide.',
      errUnsupportedMediaType: 'La requête a été rejetée car son format n’est pas pris en charge.',
      errPayloadTooLarge: 'La requête a été rejetée car elle est trop volumineuse.',
      errInvalidJson: 'La requête a été rejetée car son contenu n’est pas valide.',
      errInvalidAction: 'La requête désigne une action inconnue.',
      errMethodNotAllowed: 'La méthode de requête n’est pas prise en charge.',
      errInternal: 'L’assistant Everything local a rencontré une erreur inattendue.',
      errNetwork: 'Impossible de joindre l’assistant Everything local. Vérifiez que DSH est toujours en cours d’exécution, puis réessayez.',
      errHttp: 'L’assistant Everything local a renvoyé une erreur (HTTP {status}).',
      errInvalidResponse: 'L’assistant Everything local a renvoyé une réponse illisible.',
      errVerifyFailed: 'winget a signalé une réussite, mais Everything n’a pas été détecté ensuite. Ouvrez les détails techniques pour voir la sortie de winget ou installez-le depuis la page officielle de téléchargement.',
      errDownloadEmpty: 'winget a signalé une réussite, mais aucun nouveau fichier d’installation n’est apparu dans le dossier de téléchargement. Ouvrez les détails techniques pour voir la sortie de winget ou utilisez la page officielle de téléchargement.'
    };

    const de = {
      settingsNav: 'Everything-Suche',
      settingsTitle: 'Everything-Suche',
      settingsDesc: 'Verwalte Installation und Status von Everything. Die Suchwerkzeuge verwenden den lokalen Everything-Index.',
      panelTitle: 'Everything-Umgebung',
      panelDesc: 'Die Suchwerkzeuge benötigen die lokale Everything-App. Installiere und starte sie, um Dateinamen auf allen indexierten Laufwerken zu durchsuchen.',
      checking: 'Everything wird geprüft…',
      checkFailed: 'Prüfung fehlgeschlagen',
      recheck: 'Erneut prüfen',
      runningTitle: 'Everything läuft',
      runningDesc: 'Der Index ist bereit. Verwende mcp__everything__search, um Dateien zu finden.',
      stoppedTitle: 'Everything ist installiert, läuft aber nicht',
      stoppedDesc: 'Starte Everything, um die Suche zu aktivieren.',
      missingTitle: 'Everything wurde nicht gefunden',
      missingDesc: 'Installiere Everything oder lade es von der offiziellen Downloadseite herunter.',
      missingCustom: 'In einem eigenen Ordner installiert? Setze EVERYTHING_EXE_PATH, starte DSH neu und prüfe dann erneut.',
      unsupportedTitle: 'Dieses System ist nicht Windows',
      unsupportedDesc: 'Das Everything-Plugin unterstützt nur Windows 10 / 11.',
      install: 'Everything installieren',
      installing: 'Installation über winget. Eine UAC-Abfrage kann erscheinen…',
      installConfirm: 'Hiermit wird voidtools.Everything aus der offiziellen winget-Quelle installiert. Windows zeigt möglicherweise eine UAC-Abfrage. Fortfahren?',
      confirmInstall: 'Installation bestätigen',
      cancel: 'Abbrechen',
      downloadInstaller: 'Installer herunterladen',
      downloading: 'Installer wird heruntergeladen…',
      downloadNote: 'Der Installer wird unter {path} gespeichert',
      start: 'Everything starten',
      starting: 'Everything wird gestartet…',
      openWebsite: 'Offizielle Website',
      openDownload: 'Offizielle Downloadseite',
      installDone: 'Die Installation von Everything ist abgeschlossen.',
      alreadyInstalled: 'Everything ist bereits installiert.',
      downloadDone: 'Der Installer wurde heruntergeladen.',
      startDone: 'Everything wurde gestartet.',
      actionDone: 'Vorgang abgeschlossen.',
      operationFailed: 'Der Vorgang ist fehlgeschlagen.',
      wingetMissing: 'winget wurde nicht gefunden. Verwende stattdessen die offizielle Downloadseite.',
      wingetFailed: 'winget ist fehlgeschlagen. Öffne die technischen Details für die Ursache oder verwende die offizielle Downloadseite.',
      busy: 'Ein weiterer Everything-Vorgang läuft noch. Warte, bis er abgeschlossen ist, und versuche es erneut.',
      startFailed: 'Everything wurde gestartet, aber der Index ist noch nicht erreichbar. Prüfe es gleich noch einmal.',
      localOnly: 'Installieren, Herunterladen, Starten und Kopieren des winget-Befehls sind nur auf dem Rechner verfügbar, auf dem DSH läuft.',
      downloadFiles: 'Heruntergeladene Dateien',
      downloadDir: 'Downloadverzeichnis',
      technicalDetails: 'Technische Details',
      copyCommand: 'winget-Befehl kopieren',
      copied: 'Kopiert',
      copyFailed: 'Der Befehl konnte nicht kopiert werden. Prüfe die Zwischenablage-Berechtigung und versuche es erneut.',
      errNotInstalled: 'Everything ist noch nicht installiert.',
      errSpawnFailed: 'Everything konnte nicht gestartet werden.',
      errForbidden: 'Die Anfrage wurde abgelehnt. Nur diese DSH-Seite darf Everything-Aktionen ausführen.',
      errUnauthorized: 'Melde dich bei DSH an, bevor du Everything-Aktionen verwendest.',
      errBadHost: 'Die Anfrage wurde abgelehnt, weil die Hostadresse ungültig ist.',
      errUnsupportedMediaType: 'Die Anfrage wurde abgelehnt, weil ihr Format nicht unterstützt wird.',
      errPayloadTooLarge: 'Die Anfrage wurde abgelehnt, weil sie zu groß ist.',
      errInvalidJson: 'Die Anfrage wurde abgelehnt, weil ihr Inhalt ungültig ist.',
      errInvalidAction: 'Die Anfrage nennt eine unbekannte Aktion.',
      errMethodNotAllowed: 'Die Anfrage-Methode wird nicht unterstützt.',
      errInternal: 'Der lokale Everything-Helfer ist auf einen unerwarteten Fehler gestoßen.',
      errNetwork: 'Der lokale Everything-Helfer ist nicht erreichbar. Stelle sicher, dass DSH noch läuft, und versuche es erneut.',
      errHttp: 'Der lokale Everything-Helfer hat einen Fehler gemeldet (HTTP {status}).',
      errInvalidResponse: 'Der lokale Everything-Helfer hat eine unlesbare Antwort geliefert.',
      errVerifyFailed: 'winget meldete Erfolg, aber anschließend wurde Everything nicht gefunden. Öffne die technischen Details für die winget-Ausgabe oder installiere Everything über die offizielle Downloadseite.',
      errDownloadEmpty: 'winget meldete Erfolg, aber im Downloadordner sind keine neuen Installer-Dateien aufgetaucht. Öffne die technischen Details für die winget-Ausgabe oder verwende die offizielle Downloadseite.'
    };

    const ru = {
      settingsNav: 'Поиск Everything',
      settingsTitle: 'Поиск Everything',
      settingsDesc: 'Управление установкой и состоянием Everything. Инструменты поиска используют локальный индекс Everything.',
      panelTitle: 'Окружение Everything',
      panelDesc: 'Инструменты поиска зависят от локального приложения Everything. Установите и запустите его, чтобы искать имена файлов на всех проиндексированных дисках.',
      checking: 'Проверка Everything…',
      checkFailed: 'Не удалось выполнить проверку',
      recheck: 'Проверить снова',
      runningTitle: 'Everything запущен',
      runningDesc: 'Индекс готов. Используйте mcp__everything__search для поиска файлов.',
      stoppedTitle: 'Everything установлен, но не запущен',
      stoppedDesc: 'Запустите Everything, чтобы включить поиск.',
      missingTitle: 'Everything не найден',
      missingDesc: 'Установите Everything или скачайте его с официальной страницы загрузки.',
      missingCustom: 'Установлен в пользовательскую папку? Задайте EVERYTHING_EXE_PATH, перезапустите DSH и проверьте снова.',
      unsupportedTitle: 'Эта система не Windows',
      unsupportedDesc: 'Плагин Everything поддерживает только Windows 10 / 11.',
      install: 'Установить Everything',
      installing: 'Установка через winget. Может появиться запрос UAC…',
      installConfirm: 'Будет установлен voidtools.Everything из официального источника winget. Windows может показать запрос UAC. Продолжить?',
      confirmInstall: 'Подтвердить установку',
      cancel: 'Отмена',
      downloadInstaller: 'Скачать установщик',
      downloading: 'Загрузка установщика…',
      downloadNote: 'Установщик сохраняется в {path}',
      start: 'Запустить Everything',
      starting: 'Запуск Everything…',
      openWebsite: 'Официальный сайт',
      openDownload: 'Официальная страница загрузки',
      installDone: 'Установка Everything завершена.',
      alreadyInstalled: 'Everything уже установлен.',
      downloadDone: 'Установщик загружен.',
      startDone: 'Everything запущен.',
      actionDone: 'Готово.',
      operationFailed: 'Операция не выполнена.',
      wingetMissing: 'winget не найден. Воспользуйтесь официальной страницей загрузки.',
      wingetFailed: 'Операция winget завершилась ошибкой. Откройте технические подробности, чтобы узнать причину, или воспользуйтесь официальной страницей загрузки.',
      busy: 'Другая операция Everything ещё выполняется. Дождитесь её завершения и повторите попытку.',
      startFailed: 'Everything запущен, но его индекс пока недоступен. Проверьте ещё раз через некоторое время.',
      localOnly: 'Установка, загрузка, запуск и копирование команды winget доступны только на машине, где запущен DSH.',
      downloadFiles: 'Загруженные файлы',
      downloadDir: 'Папка загрузки',
      technicalDetails: 'Технические подробности',
      copyCommand: 'Копировать команду winget',
      copied: 'Скопировано',
      copyFailed: 'Не удалось скопировать команду. Проверьте разрешение на доступ к буферу обмена и повторите попытку.',
      errNotInstalled: 'Everything ещё не установлен.',
      errSpawnFailed: 'Не удалось запустить Everything.',
      errForbidden: 'Запрос отклонён. Выполнять действия Everything может только эта страница DSH.',
      errUnauthorized: 'Войдите в DSH, прежде чем использовать действия Everything.',
      errBadHost: 'Запрос отклонён: недопустимый адрес хоста.',
      errUnsupportedMediaType: 'Запрос отклонён: формат не поддерживается.',
      errPayloadTooLarge: 'Запрос отклонён: слишком большой размер.',
      errInvalidJson: 'Запрос отклонён: содержимое не является допустимым.',
      errInvalidAction: 'Запрос указывает неизвестное действие.',
      errMethodNotAllowed: 'Метод запроса не поддерживается.',
      errInternal: 'В локальном помощнике Everything произошла непредвиденная ошибка.',
      errNetwork: 'Не удалось связаться с локальным помощником Everything. Убедитесь, что DSH всё ещё запущен, и повторите попытку.',
      errHttp: 'Локальный помощник Everything вернул ошибку (HTTP {status}).',
      errInvalidResponse: 'Локальный помощник Everything вернул нечитаемый ответ.',
      errVerifyFailed: 'winget сообщил об успехе, но после этого Everything не был обнаружен. Откройте технические подробности, чтобы увидеть вывод winget, или установите Everything с официальной страницы загрузки.',
      errDownloadEmpty: 'winget сообщил об успехе, но в папке загрузки не появились новые файлы установщика. Откройте технические подробности, чтобы увидеть вывод winget, или воспользуйтесь официальной страницей загрузки.'
    };

    const pt = {
      settingsNav: 'Pesquisa do Everything',
      settingsTitle: 'Pesquisa do Everything',
      settingsDesc: 'Gerencie a instalação e o status do Everything. As ferramentas de pesquisa usam o índice local do Everything.',
      panelTitle: 'Ambiente do Everything',
      panelDesc: 'As ferramentas de pesquisa dependem do aplicativo local Everything. Instale-o e inicie-o para pesquisar nomes de arquivos em todas as unidades indexadas.',
      checking: 'Verificando o Everything…',
      checkFailed: 'Falha na verificação',
      recheck: 'Verificar novamente',
      runningTitle: 'O Everything está em execução',
      runningDesc: 'O índice está pronto. Use mcp__everything__search para encontrar arquivos.',
      stoppedTitle: 'O Everything está instalado, mas não está em execução',
      stoppedDesc: 'Inicie o Everything para ativar a pesquisa.',
      missingTitle: 'Everything não encontrado',
      missingDesc: 'Instale o Everything ou baixe-o na página oficial de download.',
      missingCustom: 'Instalado em uma pasta personalizada? Defina EVERYTHING_EXE_PATH, reinicie o DSH e verifique novamente.',
      unsupportedTitle: 'Este sistema não é Windows',
      unsupportedDesc: 'O plugin Everything só é compatível com Windows 10 / 11.',
      install: 'Instalar Everything',
      installing: 'Instalando via winget. Uma solicitação do UAC pode aparecer…',
      installConfirm: 'Isso instala o voidtools.Everything da fonte oficial do winget. O Windows pode exibir uma solicitação do UAC. Continuar?',
      confirmInstall: 'Confirmar instalação',
      cancel: 'Cancelar',
      downloadInstaller: 'Baixar instalador',
      downloading: 'Baixando o instalador…',
      downloadNote: 'O instalador é salvo em {path}',
      start: 'Iniciar Everything',
      starting: 'Iniciando o Everything…',
      openWebsite: 'Site oficial',
      openDownload: 'Página oficial de download',
      installDone: 'A instalação do Everything foi concluída.',
      alreadyInstalled: 'O Everything já está instalado.',
      downloadDone: 'O instalador foi baixado.',
      startDone: 'O Everything foi iniciado.',
      actionDone: 'Concluído.',
      operationFailed: 'A operação falhou.',
      wingetMissing: 'winget não encontrado. Use a página oficial de download.',
      wingetFailed: 'O winget falhou. Abra os detalhes técnicos para ver a causa ou use a página oficial de download.',
      busy: 'Outra operação do Everything ainda está em andamento. Aguarde terminar e tente novamente.',
      startFailed: 'O Everything foi iniciado, mas seu índice ainda não está acessível. Verifique novamente em instantes.',
      localOnly: 'Instalar, baixar, iniciar e copiar o comando do winget só estão disponíveis na máquina que executa o DSH.',
      downloadFiles: 'Arquivos baixados',
      downloadDir: 'Diretório de download',
      technicalDetails: 'Detalhes técnicos',
      copyCommand: 'Copiar comando do winget',
      copied: 'Copiado',
      copyFailed: 'Não foi possível copiar o comando. Verifique a permissão da área de transferência e tente novamente.',
      errNotInstalled: 'O Everything ainda não está instalado.',
      errSpawnFailed: 'Não foi possível iniciar o Everything.',
      errForbidden: 'A solicitação foi rejeitada. Somente esta página do DSH pode executar ações do Everything.',
      errUnauthorized: 'Entre no DSH antes de usar as ações do Everything.',
      errBadHost: 'A solicitação foi rejeitada porque o endereço do host não é válido.',
      errUnsupportedMediaType: 'A solicitação foi rejeitada porque o formato não é compatível.',
      errPayloadTooLarge: 'A solicitação foi rejeitada porque é grande demais.',
      errInvalidJson: 'A solicitação foi rejeitada porque o conteúdo não é válido.',
      errInvalidAction: 'A solicitação indicou uma ação desconhecida.',
      errMethodNotAllowed: 'O método da solicitação não é compatível.',
      errInternal: 'O auxiliar local do Everything encontrou um erro inesperado.',
      errNetwork: 'Não foi possível acessar o auxiliar local do Everything. Verifique se o DSH ainda está em execução e tente novamente.',
      errHttp: 'O auxiliar local do Everything retornou um erro (HTTP {status}).',
      errInvalidResponse: 'O auxiliar local do Everything retornou uma resposta ilegível.',
      errVerifyFailed: 'O winget informou sucesso, mas o Everything não foi detectado depois. Abra os detalhes técnicos para ver a saída do winget ou instale pela página oficial de download.',
      errDownloadEmpty: 'O winget informou sucesso, mas nenhum novo arquivo de instalador apareceu na pasta de download. Abra os detalhes técnicos para ver a saída do winget ou use a página oficial de download.'
    };

    // Keep every locale DSH ships; missing keys (here or in future locales) fall back to English through the locale service.
    const dict = { zh, en, ja, es, fr, de, ru, pt };

    const STYLE = [
      '.everything-ui-page { display: flex; flex-direction: column; gap: 18px; padding: 4px 0 24px; max-width: 860px; min-width: 0; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }',
      '.everything-ui-page-head { display: flex; align-items: center; gap: 12px; min-width: 0; }',
      '.everything-ui-page-head > div { min-width: 0; }',
      '.everything-ui-page-title { margin: 0; font-size: 20px; font-weight: 650; letter-spacing: -0.01em; }',
      '.everything-ui-page-sub { margin: 4px 0 0; font-size: 13px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }',
      '.everything-ui-card { position: relative; min-width: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-layer-1); padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; color: var(--dsw-alias-label-primary); font-size: 13px; overflow-wrap: anywhere; }',
      '.everything-ui-head { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }',
      '.everything-ui-heading { min-width: 0; }',
      '.everything-ui-title { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4; }',
      '.everything-ui-sub { margin: 3px 0 0; font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }',
      '.everything-ui-statusblock { display: flex; flex-direction: column; gap: 6px; min-width: 0; border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 12px; }',
      '.everything-ui-statusline { display: flex; align-items: center; gap: 8px; min-height: 20px; min-width: 0; }',
      '.everything-ui-status-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }',
      '.everything-ui-status-title:focus { outline: none; }',
      '.everything-ui-dot { width: 8px; height: 8px; border-radius: 50%; flex: 0 0 auto; background: var(--dsw-alias-state-idle-primary); }',
      '.everything-ui-dot-ok { background: var(--dsw-alias-state-success-primary); }',
      '.everything-ui-dot-warn { background: var(--dsw-alias-state-warn-primary); }',
      '.everything-ui-dot-error { background: var(--dsw-alias-state-error-primary); }',
      '.everything-ui-spinner { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--dsw-alias-brand-primary); animation: everything-ui-spin .8s linear infinite; flex: 0 0 auto; }',
      '@keyframes everything-ui-spin { to { transform: rotate(360deg); } }',
      '.everything-ui-progress { display: flex; align-items: center; gap: 8px; font-size: 12.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }',
      '.everything-ui-desc { margin: 0; font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }',
      '.everything-ui-meta { display: flex; flex-wrap: wrap; gap: 6px 10px; min-width: 0; font: 11.5px/1.5 Consolas, SFMono-Regular, Menlo, monospace; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }',
      '.everything-ui-meta-chip { min-width: 0; max-width: 100%; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); border-radius: 6px; padding: 2px 7px; overflow-wrap: anywhere; word-break: break-word; }',
      '.everything-ui-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-width: 0; }',
      '.everything-ui-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 8px 14px; font: inherit; font-size: 12.5px; font-weight: 500; line-height: 1.45; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 38px; max-width: 100%; box-sizing: border-box; text-align: center; overflow-wrap: anywhere; }',
      '.everything-ui-btn:hover:not(:disabled):not([aria-disabled="true"]) { border-color: var(--dsw-alias-brand-primary); }',
      '.everything-ui-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }',
      '.everything-ui-btn:disabled, .everything-ui-btn[aria-disabled="true"] { opacity: .55; cursor: default; }',
      '.everything-ui-btn-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-2)); font-weight: 600; }',
      '.everything-ui-confirm { border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }',
      '.everything-ui-confirm[hidden] { display: none; }',
      '.everything-ui-confirm-text { font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }',
      '.everything-ui-result { min-width: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; background: var(--dsw-alias-bg-layer-2); font-size: 12.5px; line-height: 1.55; }',
      '.everything-ui-result-ok { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, var(--dsw-alias-border-l1)); }',
      '.everything-ui-result-err { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, var(--dsw-alias-border-l1)); }',
      '.everything-ui-result-title { margin: 0; font-weight: 600; }',
      '.everything-ui-details { min-width: 0; }',
      '.everything-ui-details summary { cursor: pointer; color: var(--dsw-alias-label-secondary); font-size: 12px; border-radius: 4px; }',
      '.everything-ui-details summary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }',
      '.everything-ui-pre { margin: 8px 0 0; padding: 10px; border-radius: 8px; background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l1); max-height: 180px; overflow: auto; font: 11.5px/1.5 Consolas, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; color: var(--dsw-alias-label-secondary); }',
      '.everything-ui-notes { display: flex; flex-direction: column; gap: 4px; min-width: 0; }',
      '.everything-ui-note { margin: 0; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }',
      '.everything-ui-progress:empty, .everything-ui-live:empty { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }',
      '@media (prefers-reduced-motion: reduce) { .everything-ui-spinner { animation: none; } }',
      '@media (max-width: 520px) { .everything-ui-card { padding: 14px 16px; } .everything-ui-btn { width: auto; } }'
    ].join('\n');

    const ERROR_CODE_KEYS = {
      'winget-missing': 'wingetMissing',
      'winget-failed': 'wingetFailed',
      busy: 'busy',
      'start-failed': 'startFailed',
      'local-only': 'localOnly',
      'not-installed': 'errNotInstalled',
      unsupported: 'unsupportedDesc',
      'spawn-failed': 'errSpawnFailed',
      'invalid-action': 'errInvalidAction',
      'method-not-allowed': 'errMethodNotAllowed',
      'bad-host': 'errBadHost',
      forbidden: 'errForbidden',
      unauthorized: 'errUnauthorized',
      'unsupported-media-type': 'errUnsupportedMediaType',
      'payload-too-large': 'errPayloadTooLarge',
      'invalid-json': 'errInvalidJson',
      internal: 'errInternal',
      network: 'errNetwork',
      'http-error': 'errHttp',
      'invalid-response': 'errInvalidResponse',
      'verify-failed': 'errVerifyFailed',
      'download-empty': 'errDownloadEmpty'
    };

    let idSeed = 0;

    function useStableId(prefix) {
      const ref = useRef(null);
      if (ref.current === null) {
        idSeed += 1;
        ref.current = prefix + '-' + idSeed;
      }
      return ref.current;
    }

    function Mark({ size = 28 }) {
      const gradientId = useStableId('everything-ui-mark');
      return h('svg', {
        width: size, height: size, viewBox: '0 0 128 128', 'aria-hidden': 'true', focusable: 'false',
        style: { flex: '0 0 auto', borderRadius: Math.round(size * 0.23), display: 'block' }
      },
        h('defs', null,
          h('linearGradient', { id: gradientId, x1: '14', y1: '6', x2: '114', y2: '122', gradientUnits: 'userSpaceOnUse' },
            h('stop', { offset: '0', stopColor: '#2563eb' }),
            h('stop', { offset: '0.48', stopColor: '#0ea5e9' }),
            h('stop', { offset: '1', stopColor: '#0d9488' })
          )
        ),
        h('rect', { x: 2, y: 2, width: 124, height: 124, rx: 30, fill: 'url(#' + gradientId + ')' }),
        h('g', { fill: '#ffffff' },
          h('rect', { x: 24, y: 29, width: 43, height: 8, rx: 4 }),
          h('rect', { x: 24, y: 43, width: 33, height: 8, rx: 4, opacity: 0.9 }),
          h('rect', { x: 24, y: 57, width: 21, height: 8, rx: 4, opacity: 0.82 })
        ),
        h('circle', { cx: 78, cy: 75, r: 21, fill: '#ffffff', fillOpacity: 0.13, stroke: '#ffffff', strokeWidth: 8.5 }),
        h('path', { d: 'M92 90 L105 103', fill: 'none', stroke: '#ffffff', strokeWidth: 10.5, strokeLinecap: 'round' })
      );
    }

    function abortedError() {
      const error = new Error('Request aborted');
      error.name = 'AbortError';
      error.code = 'aborted';
      return error;
    }

    async function callAction(action, options) {
      const signal = options && options.signal;
      let response;
      try {
        response = await fetch(ACTION_URL, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action }),
          signal
        });
      } catch (cause) {
        if (cause && (cause.name === 'AbortError' || (signal && signal.aborted))) throw abortedError();
        const raw = cause && cause.message ? String(cause.message) : 'Network error';
        const error = new Error(raw);
        error.code = 'network';
        error.detail = raw;
        throw error;
      }
      let data = null;
      let invalidJson = false;
      try { data = await response.json(); } catch (_) { invalidJson = true; }
      if (!response.ok) {
        const raw = data && typeof data.message === 'string' ? data.message : 'HTTP ' + response.status;
        const error = new Error(raw);
        error.code = data && typeof data.code === 'string'
          ? data.code
          : response.status === 401 ? 'unauthorized' : response.status === 403 ? 'forbidden' : 'http-error';
        error.status = response.status;
        error.detail = raw + ' (HTTP ' + response.status + ')';
        throw error;
      }
      if (invalidJson || !data || typeof data !== 'object' || Array.isArray(data)) {
        const error = new Error('Empty response from the Everything helper.');
        error.code = 'invalid-response';
        error.detail = 'Unreadable response from ' + ACTION_URL + ' (HTTP ' + response.status + ')';
        throw error;
      }
      return data;
    }

    function formatBytes(size) {
      if (!Number.isFinite(size)) return '';
      if (size < 1024) return size + ' B';
      const units = ['KB', 'MB', 'GB'];
      let value = size / 1024;
      let unit = 0;
      while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
      return (value >= 10 ? value.toFixed(0) : value.toFixed(1)) + ' ' + units[unit];
    }

    function formatMessage(template, values) {
      if (typeof template !== 'string' || !values) return template;
      return template.replace(/\{(\w+)\}/g, (match, name) => (Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match));
    }

    function describeResult(t, result) {
      if (!result) return '';
      if (result.ok) {
        if (result.action === 'install') return result.alreadyInstalled ? t('alreadyInstalled') : t('installDone');
        if (result.action === 'download') return t('downloadDone');
        if (result.action === 'start') return t('startDone');
        return t('actionDone');
      }
      const key = result.code && ERROR_CODE_KEYS[result.code];
      if (key === 'errHttp') return formatMessage(t('errHttp'), { status: result.status !== undefined && result.status !== null ? result.status : '?' });
      return t(key || 'operationFailed');
    }

    function describeError(t, error) {
      if (!error) return '';
      const key = error.code && ERROR_CODE_KEYS[error.code];
      if (key === 'errHttp') return formatMessage(t('errHttp'), { status: error.status !== undefined && error.status !== null ? error.status : '?' });
      return t(key || 'operationFailed');
    }

    function collectResultDetails(result) {
      const lines = [];
      if (result.code) lines.push('code: ' + result.code);
      if (result.exitCode !== undefined && result.exitCode !== null) lines.push('exitCode: ' + result.exitCode);
      if (result.message) lines.push('message: ' + String(result.message));
      if (result.output) lines.push(String(result.output));
      return lines;
    }

    function collectErrorDetails(error) {
      const lines = [];
      if (!error) return lines;
      if (error.code) lines.push('code: ' + error.code);
      if (error.status !== undefined && error.status !== null) lines.push('status: ' + error.status);
      const raw = error.detail !== undefined && error.detail !== null && error.detail !== '' ? error.detail : error.message;
      if (raw) lines.push(String(raw));
      return lines;
    }

    function detailsNode(t, lines, key) {
      if (!lines || lines.length === 0) return null;
      return h('details', { key, className: 'everything-ui-details' },
        h('summary', null, t('technicalDetails')),
        h('pre', { className: 'everything-ui-pre' }, lines.join('\n'))
      );
    }

    async function copyText(text) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
          return true;
        }
      } catch (_) { /* fall through to the legacy copy path */ }
      try {
        if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return false;
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        area.style.left = '-9999px';
        document.body.appendChild(area);
        if (typeof area.select === 'function') area.select();
        if (typeof area.setSelectionRange === 'function') area.setSelectionRange(0, text.length);
        const copied = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
        if (typeof area.remove === 'function') area.remove();
        else if (typeof document.body.removeChild === 'function') document.body.removeChild(area);
        return Boolean(copied);
      } catch (_) {
        return false;
      }
    }

    function useEverything() {
      const [status, setStatus] = useState(null);
      const [loading, setLoading] = useState(true);
      const [error, setError] = useState(null);
      const [pending, setPending] = useState(null);
      const [result, setResult] = useState(null);
      const alive = useRef(true);
      const requestSeq = useRef(0);
      const abortRef = useRef(null);
      const actionLock = useRef(false);
      const loadingRef = useRef(true);
      const statusErrorRef = useRef(null);

      const abortInFlight = () => {
        const controller = abortRef.current;
        abortRef.current = null;
        if (controller && typeof controller.abort === 'function') controller.abort();
      };

      const refresh = useCallback(async (options) => {
        const silent = Boolean(options && options.silent);
        if (!alive.current) return;
        const requestId = ++requestSeq.current;
        abortInFlight();
        let controller = null;
        if (typeof AbortController === 'function') {
          controller = new AbortController();
          abortRef.current = controller;
        }
        if (!silent) {
          loadingRef.current = true;
          setLoading(true);
          statusErrorRef.current = null;
          setError(null);
        }
        try {
          const next = await callAction('status', controller ? { signal: controller.signal } : {});
          if (!alive.current || requestId !== requestSeq.current) return;
          setStatus(next);
          // A silent poll only clears an earlier status-check failure; it must not erase
          // the error of a failed install/download/start action.
          if (silent && statusErrorRef.current) {
            statusErrorRef.current = null;
            setError(null);
          }
        } catch (caught) {
          if (!alive.current || requestId !== requestSeq.current) return;
          if (caught && (caught.name === 'AbortError' || caught.code === 'aborted')) return;
          if (!silent) {
            statusErrorRef.current = caught;
            setError(caught);
          }
        } finally {
          if (alive.current && requestId === requestSeq.current) {
            abortRef.current = null;
            if (!silent) {
              loadingRef.current = false;
              setLoading(false);
            }
          }
        }
      }, []);

      useEffect(() => {
        alive.current = true;
        return () => {
          alive.current = false;
          requestSeq.current += 1;
          abortInFlight();
        };
      }, []);

      useEffect(() => { void refresh(); }, [refresh]);

      const run = useCallback(async (action) => {
        if (!alive.current) return;
        if (actionLock.current) return;
        actionLock.current = true;
        // A pending action makes any in-flight status response stale.
        requestSeq.current += 1;
        abortInFlight();
        loadingRef.current = false;
        setLoading(false);
        setPending(action);
        setResult(null);
        statusErrorRef.current = null;
        setError(null);
        try {
          const answer = await callAction(action);
          if (!alive.current) return;
          setResult({ ...answer, action });
          if (answer && answer.status && typeof answer.status === 'object') {
            setStatus(answer.status);
            loadingRef.current = false;
            setLoading(false);
          } else {
            await refresh();
          }
        } catch (caught) {
          if (alive.current) {
            statusErrorRef.current = null;
            setError(caught);
          }
        } finally {
          actionLock.current = false;
          if (alive.current) setPending(null);
        }
      }, [refresh]);

      const shouldPoll = Boolean(status && status.platform === 'win32' && status.local !== false && !status.running);

      useEffect(() => {
        if (!shouldPoll) return undefined;
        const tick = () => {
          if (!alive.current || actionLock.current || loadingRef.current) return;
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
          void refresh({ silent: true });
        };
        const timer = setInterval(tick, POLL_INTERVAL_MS);
        let onVisibilityChange = null;
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          onVisibilityChange = () => {
            if (document.visibilityState === 'visible') tick();
          };
          document.addEventListener('visibilitychange', onVisibilityChange);
        }
        return () => {
          clearInterval(timer);
          if (onVisibilityChange && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('visibilitychange', onVisibilityChange);
          }
        };
      }, [shouldPoll, refresh]);

      return { status, loading, error, pending, result, refresh, run };
    }

    function EverythingCard({ t, controller }) {
      const { status, loading, error, pending, result, refresh, run } = controller;
      const [confirming, setConfirming] = useState(null);
      const [copyState, setCopyState] = useState('idle');
      const baseId = useStableId('everything-ui-panel');
      const panelTitleId = baseId + '-title';
      const confirmPanelId = baseId + '-confirm';
      const confirmTextId = baseId + '-confirm-text';
      const installBtnRef = useRef(null);
      const confirmPanelRef = useRef(null);
      const confirmBtnRef = useRef(null);
      const statusTitleRef = useRef(null);
      const restoreFocusRef = useRef(false);
      const copyTimerRef = useRef(null);
      const mountedRef = useRef(true);
      const pendingBeforeRef = useRef(null);

      const busy = pending !== null;
      const canInstall = Boolean(status && status.platform === 'win32' && status.local !== false && status.wingetAvailable && !status.installed);
      const confirmOpen = confirming === 'install' && canInstall;

      let tone = 'idle';
      let title = t('checking');
      let desc = '';
      if (status) {
        if (status.platform !== 'win32') {
          tone = 'idle'; title = t('unsupportedTitle'); desc = t('unsupportedDesc');
        } else if (status.running) {
          tone = 'ok'; title = t('runningTitle'); desc = t('runningDesc');
        } else if (status.installed) {
          tone = 'warn'; title = t('stoppedTitle'); desc = t('stoppedDesc');
        } else {
          tone = 'error'; title = t('missingTitle'); desc = t('missingDesc');
        }
      } else if (error) {
        tone = 'error'; title = t('checkFailed'); desc = '';
      }

      const meta = [];
      if (status) {
        if (status.everythingVersion) meta.push('Everything ' + status.everythingVersion);
        if (status.esVersion) meta.push('es.exe ' + status.esVersion);
        if (status.exePath) meta.push(status.exePath);
      }

      const closeConfirm = useCallback((restoreFocus) => {
        restoreFocusRef.current = restoreFocus !== false;
        setConfirming(null);
      }, []);

      useEffect(() => {
        if (confirmOpen) {
          const confirmButton = confirmBtnRef.current;
          if (confirmButton && typeof confirmButton.focus === 'function') confirmButton.focus();
          return;
        }
        if (restoreFocusRef.current) {
          restoreFocusRef.current = false;
          const installButton = installBtnRef.current;
          if (installButton && typeof installButton.focus === 'function') installButton.focus();
        }
      }, [confirmOpen]);

      useEffect(() => {
        if (!confirmOpen) return undefined;
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined;
        const onKeyDown = (event) => {
          if (!event || event.key !== 'Escape' || event.defaultPrevented) return;
          // Only consume Escape while focus is still on the confirmation UI; a dialog
          // opened on top of the card must receive Escape first.
          const active = typeof document !== 'undefined' ? document.activeElement : null;
          const panel = confirmPanelRef.current;
          const withinPanel = Boolean(panel && active && ((typeof panel.contains === 'function' && panel.contains(active)) || panel === active));
          const onTrigger = Boolean(installBtnRef.current && active === installBtnRef.current);
          if (!withinPanel && !onTrigger) return;
          if (typeof event.preventDefault === 'function') event.preventDefault();
          if (typeof event.stopPropagation === 'function') event.stopPropagation();
          closeConfirm(true);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
          if (typeof document.removeEventListener === 'function') document.removeEventListener('keydown', onKeyDown);
        };
      }, [confirmOpen, closeConfirm]);

      useEffect(() => {
        mountedRef.current = true;
        return () => {
          mountedRef.current = false;
          if (copyTimerRef.current !== null) {
            clearTimeout(copyTimerRef.current);
            copyTimerRef.current = null;
          }
        };
      }, []);

      useEffect(() => {
        const wasBusy = pendingBeforeRef.current !== null;
        pendingBeforeRef.current = pending;
        if (!wasBusy || pending !== null) return;
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        if ((!active || active === document.body) && statusTitleRef.current && typeof statusTitleRef.current.focus === 'function') {
          statusTitleRef.current.focus();
        }
      }, [pending]);

      const handleCopy = useCallback(() => {
        void (async () => {
          const copied = await copyText(WINGET_COMMAND);
          if (!mountedRef.current) return;
          setCopyState(copied ? 'copied' : 'failed');
          if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
          copyTimerRef.current = setTimeout(() => {
            copyTimerRef.current = null;
            if (mountedRef.current) setCopyState('idle');
          }, COPY_RESET_MS);
        })();
      }, []);

      const handleInstallClick = () => {
        if (busy) return;
        if (confirmOpen) { closeConfirm(true); return; }
        setConfirming('install');
      };

      const handleConfirmClick = () => {
        if (busy) return;
        closeConfirm(true);
        void run('install');
      };

      const handleConfirmKeyDown = (event) => {
        if (!event || event.key !== 'Escape' || event.defaultPrevented) return;
        if (typeof event.preventDefault === 'function') event.preventDefault();
        if (typeof event.stopPropagation === 'function') event.stopPropagation();
        closeConfirm(true);
      };

      let progressText = '';
      if (pending === 'install') progressText = t('installing');
      else if (pending === 'download') progressText = t('downloading');
      else if (pending === 'start') progressText = t('starting');
      else if (loading && status) progressText = t('checking');
      else if (copyState === 'copied') progressText = t('copied');
      else if (copyState === 'failed') progressText = t('copyFailed');
      const progressBusy = busy || (loading && Boolean(status));
      const progressNode = progressText
        ? [
            progressBusy ? h('span', { key: 'spinner', className: 'everything-ui-spinner', 'aria-hidden': 'true' }) : null,
            h('span', { key: 'text' }, progressText)
          ]
        : null;

      const actions = [];
      const linkButton = (key, href, label, primary) => h('a', {
        key, className: 'everything-ui-btn' + (primary ? ' everything-ui-btn-primary' : ''),
        href, target: '_blank', rel: 'noopener noreferrer'
      }, label);
      const refreshButton = (primary) => h('button', {
        key: 'refresh', type: 'button',
        className: 'everything-ui-btn' + (primary ? ' everything-ui-btn-primary' : ''),
        disabled: busy || loading, onClick: () => { void refresh(); }
      }, loading ? t('checking') : t('recheck'));
      const installButton = () => h('button', {
        key: 'install', ref: installBtnRef, type: 'button', className: 'everything-ui-btn everything-ui-btn-primary',
        'aria-expanded': confirmOpen ? 'true' : 'false',
        'aria-controls': confirmPanelId,
        'aria-disabled': busy ? 'true' : undefined,
        onClick: handleInstallClick
      }, pending === 'install' ? t('installing') : t('install'));
      const copyButton = () => h('button', {
        key: 'copy', type: 'button', className: 'everything-ui-btn',
        onClick: handleCopy
      }, copyState === 'copied' ? t('copied') : t('copyCommand'));
      const downloadButton = () => h('button', {
        key: 'download', type: 'button', className: 'everything-ui-btn',
        disabled: busy, onClick: () => { void run('download'); }
      }, pending === 'download' ? t('downloading') : t('downloadInstaller'));
      const startButton = () => h('button', {
        key: 'start', type: 'button', className: 'everything-ui-btn everything-ui-btn-primary',
        disabled: busy, onClick: () => { void run('start'); }
      }, pending === 'start' ? t('starting') : t('start'));

      const website = (status && status.websiteUrl) || WEBSITE_URL;
      const downloadPage = (status && status.downloadUrl) || DOWNLOAD_URL;
      let downloadIsPrimary = false;

      if (!status) {
        actions.push(refreshButton(true));
        if (error) {
          actions.push(linkButton('download-page', downloadPage, t('openDownload'), false));
          actions.push(linkButton('website', website, t('openWebsite'), false));
        }
      } else if (status.platform !== 'win32') {
        actions.push(refreshButton(false));
      } else if (status.local === false) {
        actions.push(refreshButton(false));
      } else if (status.running) {
        actions.push(refreshButton(false));
      } else if (status.installed) {
        actions.push(startButton());
        actions.push(refreshButton(false));
      } else if (status.wingetAvailable) {
        actions.push(installButton());
        actions.push(copyButton());
        actions.push(downloadButton());
        actions.push(refreshButton(false));
      } else {
        downloadIsPrimary = true;
        actions.push(linkButton('download-page', downloadPage, t('openDownload'), true));
        actions.push(refreshButton(false));
      }

      if (status && status.platform === 'win32') {
        actions.push(linkButton('website', website, t('openWebsite'), false));
        if (!downloadIsPrimary) actions.push(linkButton('download-page', downloadPage, t('openDownload'), false));
      }

      let resultPanel = null;
      if (result) {
        const ok = result.ok === true;
        const parts = [
          h('p', { key: 'title', className: 'everything-ui-result-title' }, describeResult(t, result))
        ];
        if (result.downloadDir) parts.push(h('div', { key: 'dir', className: 'everything-ui-meta' }, t('downloadDir') + ': ' + result.downloadDir));
        if (Array.isArray(result.files) && result.files.length > 0) {
          parts.push(h('div', { key: 'files', className: 'everything-ui-meta' }, t('downloadFiles') + ': ' + result.files.map((file) => file.name + (file.size != null ? ' (' + formatBytes(file.size) + ')' : '')).join(', ')));
        }
        const resultDetails = detailsNode(t, collectResultDetails(result), 'details');
        if (resultDetails) parts.push(resultDetails);
        resultPanel = h('div', { className: 'everything-ui-result ' + (ok ? 'everything-ui-result-ok' : 'everything-ui-result-err') }, parts);
      }

      let errorPanel = null;
      if (error) {
        const errorParts = [
          h('p', { key: 'title', className: 'everything-ui-result-title' }, describeError(t, error))
        ];
        const errorDetails = detailsNode(t, collectErrorDetails(error), 'details');
        if (errorDetails) errorParts.push(errorDetails);
        errorPanel = h('div', { className: 'everything-ui-result everything-ui-result-err' }, errorParts);
      }

      const notes = [];
      if (status && status.platform === 'win32' && status.local !== false) {
        if (!status.installed && !status.wingetAvailable) notes.push(t('wingetMissing'));
        if (status.wingetAvailable && typeof status.downloadDir === 'string' && status.downloadDir !== '') {
          notes.push(formatMessage(t('downloadNote'), { path: status.downloadDir }));
        }
        if (status.installed && !status.exePath) notes.push(t('missingCustom'));
      }
      if (status && status.local === false) notes.push(t('localOnly'));

      const statusDetailLines = [];
      if (status && status.local !== false && status.esError) statusDetailLines.push('esError: ' + status.esError);

      return h('section', { className: 'everything-ui-card', 'aria-labelledby': panelTitleId },
        h('div', { className: 'everything-ui-head' },
          h(Mark, { size: 30 }),
          h('div', { className: 'everything-ui-heading' },
            h('h3', { id: panelTitleId, className: 'everything-ui-title' }, t('panelTitle')),
            h('p', { className: 'everything-ui-sub' }, t('panelDesc'))
          )
        ),
        h('div', { className: 'everything-ui-statusblock' },
          h('div', { className: 'everything-ui-statusline' },
            loading && !status
              ? h('span', { key: 'spinner', className: 'everything-ui-spinner', 'aria-hidden': 'true' })
              : h('span', { key: 'dot', className: 'everything-ui-dot everything-ui-dot-' + tone, 'aria-hidden': 'true' }),
            h('h4', { ref: statusTitleRef, tabIndex: -1, className: 'everything-ui-status-title' }, loading && !status ? t('checking') : title)
          ),
          desc ? h('p', { className: 'everything-ui-desc' }, desc) : null,
          meta.length > 0
            ? h('div', { className: 'everything-ui-meta' }, meta.map((item, index) => h('span', { key: index, className: 'everything-ui-meta-chip', title: item }, item)))
            : null,
          detailsNode(t, statusDetailLines, 'status-details'),
          h('div', {
            className: 'everything-ui-progress',
            role: 'status',
            'aria-live': 'polite',
            'aria-atomic': 'true',
            'aria-busy': progressBusy ? 'true' : 'false'
          }, progressNode)
        ),
        h('div', {
          ref: confirmPanelRef,
          id: confirmPanelId,
          role: 'region',
          'aria-labelledby': confirmTextId,
          className: 'everything-ui-confirm',
          hidden: !confirmOpen,
          onKeyDown: confirmOpen ? handleConfirmKeyDown : undefined
        },
          h('div', { id: confirmTextId, className: 'everything-ui-confirm-text' }, t('installConfirm')),
          h('div', { className: 'everything-ui-actions' },
            h('button', {
              ref: confirmBtnRef, type: 'button', className: 'everything-ui-btn everything-ui-btn-primary', disabled: busy,
              'aria-describedby': confirmTextId, onClick: handleConfirmClick
            }, t('confirmInstall')),
            h('button', {
              type: 'button', className: 'everything-ui-btn', disabled: busy,
              onClick: () => closeConfirm(true)
            }, t('cancel'))
          )
        ),
        actions.length > 0 ? h('div', { className: 'everything-ui-actions' }, actions) : null,
        notes.length > 0
          ? h('div', { className: 'everything-ui-notes' }, notes.map((note, index) => h('p', { key: index, className: 'everything-ui-note' }, note)))
          : null,
        h('div', { className: 'everything-ui-live', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }, resultPanel),
        h('div', { className: 'everything-ui-live', role: 'alert', 'aria-live': 'assertive', 'aria-atomic': 'true' }, errorPanel)
      );
    }

    function CardWithHook({ t }) {
      const controller = useEverything();
      return h(EverythingCard, { t, controller });
    }

    function SettingsPage({ t }) {
      return h(React.Fragment, null,
        h('style', null, STYLE),
        h('div', { className: 'everything-ui-page' },
          h('div', { className: 'everything-ui-page-head' },
            h(Mark, { size: 34 }),
            h('div', null,
              h('h2', { className: 'everything-ui-page-title' }, t('settingsTitle')),
              h('p', { className: 'everything-ui-page-sub' }, t('settingsDesc'))
            )
          ),
          h(CardWithHook, { t })
        )
      );
    }

    // DSH renders this slot inside the bundle detail page's Settings tab. The subject
    // arrives for every bundle, so only claim our own and render nothing for the rest.
    function BundleSettingsSection({ t, subject }) {
      if (!subject || subject.kind !== 'bundle' || !subject.pkg || subject.pkg.name !== PACKAGE_NAME) return null;
      return h(React.Fragment, null,
        h('style', null, STYLE),
        h(CardWithHook, { t })
      );
    }

    // Navigation icon is addressed by the matching settings.section id.
    function SettingsIcon({ size = 18 }) {
      return h(Mark, { size: size || 18 });
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dict), 'everything-ui: locale');
        // DSH Settings entry. DSH 0.4.1 also derives the bundle row configuration page
        // (everything-ui, whose module name equals this package name) from this section.
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'everything-search', order: 35,
          label: () => ctx.locale.bind(NS)('settingsNav'), locale: NS
        }, SettingsPage));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon', id: 'everything-search', order: 35
        }, SettingsIcon));
        // Same card directly in the bundle detail page's Settings tab.
        ctx.slots.inject('plugins.bundle.settings', () => ctx.slots.register({
          name: 'plugins.bundle.settings', id: 'everything-environment', order: 20, locale: NS
        }, BundleSettingsSection));
      }
    };
  }
});
