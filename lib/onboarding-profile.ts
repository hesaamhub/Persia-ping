import { ALL_SERVER_NODES, type ServerNode } from './preview-servers';

export type OnboardingGoal = 'social' | 'gaming' | 'streaming' | 'work' | 'iran_abroad';
export type OnboardingNetwork = 'mci' | 'irancell' | 'wifi' | 'mixed';

export interface PersonalizedSetup {
  goal: OnboardingGoal;
  network: OnboardingNetwork;
  recommendedServer: ServerNode;
  backupServers: ServerNode[];
  autoMode: boolean;
  protocolFa: string;
  protocolEn: string;
  routeBadgeFa: string;
  routeBadgeEn: string;
  mirrorHeadlineFa: string;
  mirrorHeadlineEn: string;
  mirrorSummaryFa: string;
  mirrorSummaryEn: string;
  networkLabelFa: string;
  networkLabelEn: string;
  goalLabelFa: string;
  goalLabelEn: string;
}

const GOAL_META: Record<
  OnboardingGoal,
  {
    primaryId: string;
    backupIds: string[];
    autoMode: boolean;
    goalLabelFa: string;
    goalLabelEn: string;
    protocolFa: string;
    protocolEn: string;
    routeBadgeFa: string;
    routeBadgeEn: string;
  }
> = {
  social: {
    primaryId: 'de-fra-1',
    backupIds: ['tr-ist-1', 'nl-ams-1'],
    autoMode: true,
    goalLabelFa: 'وب‌گردی و شبکه‌های اجتماعی',
    goalLabelEn: 'Social & Everyday Browsing',
    protocolFa: 'VLESS Reality · ضد اختلال هوشمند',
    protocolEn: 'VLESS Reality · Smart Anti-Disruption',
    routeBadgeFa: 'مسیر خودکار بدون قطعی',
    routeBadgeEn: 'Zero-Drop Auto Route',
  },
  gaming: {
    primaryId: 'de-fra-1',
    backupIds: ['tr-ist-1', 'se-sto-1'],
    autoMode: false,
    goalLabelFa: 'گیمینگ و پینگ پایین',
    goalLabelEn: 'Gaming & Low Ping',
    protocolFa: 'VLESS Reality · پینگ پایدار گیمینگ',
    protocolEn: 'VLESS Reality · Low-Jitter Gaming',
    routeBadgeFa: 'بهینه‌سازی شده برای پینگ پایین',
    routeBadgeEn: 'Low-Latency Gaming Route',
  },
  streaming: {
    primaryId: 'nl-ams-1',
    backupIds: ['se-sto-1', 'de-fra-1'],
    autoMode: false,
    goalLabelFa: 'استریم و یوتیوب بدون بافر',
    goalLabelEn: 'Streaming & 4K YouTube',
    protocolFa: 'VLESS Reality · پهنای باند آزاد',
    protocolEn: 'VLESS Reality · Full-Bandwidth Stream',
    routeBadgeFa: 'سرعت کامل برای ویدیو 4K',
    routeBadgeEn: 'Buffer-Free 4K Route',
  },
  work: {
    primaryId: 'ch-zrh-1',
    backupIds: ['de-nue-1', 'gb-lon-1'],
    autoMode: false,
    goalLabelFa: 'کار، ترید و اتصال ثابت',
    goalLabelEn: 'Remote Work & Trading',
    protocolFa: 'VLESS Reality · IP پایدار و امن',
    protocolEn: 'VLESS Reality · Stable Clean IP',
    routeBadgeFa: 'IP تمیز و پایدار اروپا',
    routeBadgeEn: 'Clean Stable European IP',
  },
  iran_abroad: {
    primaryId: 'ir-thr-1',
    backupIds: ['tr-ist-1', 'de-fra-1'],
    autoMode: false,
    goalLabelFa: 'دسترسی از خارج به سایت‌های ایرانی',
    goalLabelEn: 'Iran Access from Abroad',
    protocolFa: 'VLESS Reality · مسیر مستقیم ایران',
    protocolEn: 'VLESS Reality · Direct Iran Gateway',
    routeBadgeFa: 'درگاه امن بانکی و اداری ایران',
    routeBadgeEn: 'Direct Iran Banking Gateway',
  },
};

const NETWORK_META: Record<
  OnboardingNetwork,
  { labelFa: string; labelEn: string; tuningFa: string; tuningEn: string }
> = {
  mci: {
    labelFa: 'همراه اول',
    labelEn: 'MCI (Hamrah-e Aval)',
    tuningFa: 'عبور هوشمند روی شبکه همراه اول',
    tuningEn: 'Tuned for MCI mobile routing',
  },
  irancell: {
    labelFa: 'ایرانسل و رایتل',
    labelEn: 'Irancell / Rightel',
    tuningFa: 'پایدارسازی پکت روی ایرانسل و رایتل',
    tuningEn: 'Packet-stabilized for Irancell/Rightel',
  },
  wifi: {
    labelFa: 'وای‌فای و فیبر خانگی',
    labelEn: 'Home Wi-Fi & Fiber',
    tuningFa: 'حداکثر سرعت روی وای‌فای و فیبر',
    tuningEn: 'Maximum throughput for Wi-Fi & Fiber',
  },
  mixed: {
    labelFa: 'ترکیبی (موبایل و وای‌فای)',
    labelEn: 'Mixed (Mobile + Wi-Fi)',
    tuningFa: 'تغییر مسیر خودکار بین موبایل و وای‌فای',
    tuningEn: 'Seamless handoff across Mobile & Wi-Fi',
  },
};

/**
 * Pure recommendation engine powering the Mobbin "Mirror Effect" & "Custom Plan"
 * onboarding steps: deterministically maps user goal + network into a real server,
 * backup nodes, and tailored anti-disruption profile.
 */
export function buildPersonalizedSetup(
  goal: OnboardingGoal,
  network: OnboardingNetwork,
  servers: ServerNode[] = ALL_SERVER_NODES
): PersonalizedSetup {
  const gMeta = GOAL_META[goal];
  const nMeta = NETWORK_META[network];

  const findNode = (id: string): ServerNode | undefined =>
    servers.find((node) => node.id === id);

  const recommendedServer = findNode(gMeta.primaryId) ?? servers[0];
  const backupServers = gMeta.backupIds
    .map(findNode)
    .filter((n): n is ServerNode => Boolean(n && n.id !== recommendedServer.id));

  return {
    goal,
    network,
    recommendedServer,
    backupServers,
    autoMode: gMeta.autoMode,
    protocolFa: gMeta.protocolFa,
    protocolEn: gMeta.protocolEn,
    routeBadgeFa: gMeta.routeBadgeFa,
    routeBadgeEn: gMeta.routeBadgeEn,
    mirrorHeadlineFa: `مسیر اختصاصی ${nMeta.labelFa} شما آماده شد`,
    mirrorHeadlineEn: `Your ${nMeta.labelEn} route is ready`,
    mirrorSummaryFa: `${nMeta.tuningFa} برای ${gMeta.goalLabelFa}`,
    mirrorSummaryEn: `${nMeta.tuningEn} for ${gMeta.goalLabelEn}`,
    networkLabelFa: nMeta.labelFa,
    networkLabelEn: nMeta.labelEn,
    goalLabelFa: gMeta.goalLabelFa,
    goalLabelEn: gMeta.goalLabelEn,
  };
}
