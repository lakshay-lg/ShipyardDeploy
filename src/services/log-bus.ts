import { EventEmitter } from "node:events";
import { createClient, type RedisClientType } from "redis";

const LOG_EVENT = "deployment-log";

type LogHandler = (line: string) => void;

export class LogBus {
  private readonly emitter = new EventEmitter();
  private pubClient?: RedisClientType;
  private subClient?: RedisClientType;
  private readonly subscribedChannels = new Set<string>();
  private redisEnabled = false;

  constructor(private readonly redisUrl?: string) {}

  async connect(): Promise<void> {
    if (!this.redisUrl) {
      return;
    }

    this.pubClient = createClient({ url: this.redisUrl });
    this.subClient = createClient({ url: this.redisUrl });

    await Promise.all([this.pubClient.connect(), this.subClient.connect()]);
    this.redisEnabled = true;
  }

  async registerDeployment(deploymentId: string): Promise<void> {
    if (!this.redisEnabled || !this.subClient) {
      return;
    }

    const channel = this.channelFor(deploymentId);
    if (this.subscribedChannels.has(channel)) {
      return;
    }

    await this.subClient.subscribe(channel, (message) => {
      this.emitter.emit(this.eventFor(deploymentId), message);
    });
    this.subscribedChannels.add(channel);
  }

  async publish(deploymentId: string, line: string): Promise<void> {
    if (this.redisEnabled && this.pubClient) {
      await this.pubClient.publish(this.channelFor(deploymentId), line);
      return;
    }

    this.emitter.emit(this.eventFor(deploymentId), line);
  }

  subscribe(deploymentId: string, handler: LogHandler): () => void {
    const event = this.eventFor(deploymentId);
    this.emitter.on(event, handler);
    return () => this.emitter.off(event, handler);
  }

  private channelFor(deploymentId: string): string {
    return `logs:${deploymentId}`;
  }

  private eventFor(deploymentId: string): string {
    return `${LOG_EVENT}:${deploymentId}`;
  }
}
