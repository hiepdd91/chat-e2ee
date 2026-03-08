import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from "@nestjs/websockets";
import { UseGuards, Logger } from "@nestjs/common";
import { Server, Socket } from "socket.io";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { MessagesService } from "./messages.service";

@WebSocketGateway({
  cors: { origin: "*", credentials: true },
  namespace: "/chat",
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(ChatGateway.name);
  private connectedUsers = new Map<string, string>(); // socketId → userId

  constructor(
    private messagesService: MessagesService,
    private jwtService: JwtService,
    private config: ConfigService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth?.token;
      if (!token) throw new Error("No token");

      const payload = this.jwtService.verify(token, {
        secret: this.config.get("JWT_ACCESS_SECRET"),
      });

      this.connectedUsers.set(client.id, payload.sub);
      client.join(`user:${payload.sub}`); // user's private room
      this.logger.log(`User ${payload.sub} connected (${client.id})`);
    } catch {
      client.emit("error", { code: "UNAUTHORIZED" });
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const userId = this.connectedUsers.get(client.id);
    this.connectedUsers.delete(client.id);
    if (userId) this.logger.log(`User ${userId} disconnected`);
  }

  @SubscribeMessage("message:send")
  async handleSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: {
      conversationId: string;
      body: string; // ciphertext (base64)
      iv: string; // AES-GCM IV (base64)
      messageType?: string;
      clientMsgId: string;
      recipientId: string;
    },
  ) {
    const senderId = this.connectedUsers.get(client.id);
    if (!senderId) return client.emit("error", { code: "UNAUTHORIZED" });

    // Lưu message vào DB
    const message = await this.messagesService.saveMessage({
      conversationId: data.conversationId,
      senderId,
      body: data.body,
      iv: data.iv,
      messageType: data.messageType as any,
    });

    // ACK về sender
    // Thay đoạn emit delivered
    client.emit("message:delivered", {
      messageId: message.id,
      clientMsgId: data.clientMsgId,
      message: {
        id: message.id,
        conversationId: message.conversationId,
        senderId: message.senderId,
        body: message.body,
        iv: message.iv,
        messageType: message.messageType,
        status: message.status,
        createdAt: message.createdAt,
      },
    });

    // Forward đến recipient
    this.server.to(`user:${data.recipientId}`).emit("message:new", {
      id: message.id,
      conversationId: message.conversationId,
      senderId: message.senderId,
      body: message.body,
      iv: message.iv,
      messageType: message.messageType,
      createdAt: message.createdAt,
    });
  }

  @SubscribeMessage("typing:start")
  handleTypingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId: string; recipientId: string },
  ) {
    const userId = this.connectedUsers.get(client.id);
    this.server.to(`user:${data.recipientId}`).emit("typing:indicator", {
      conversationId: data.conversationId,
      userId,
      isTyping: true,
    });
  }

  @SubscribeMessage("typing:stop")
  handleTypingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId: string; recipientId: string },
  ) {
    const userId = this.connectedUsers.get(client.id);
    this.server.to(`user:${data.recipientId}`).emit("typing:indicator", {
      conversationId: data.conversationId,
      userId,
      isTyping: false,
    });
  }

  @SubscribeMessage("message:read")
  async handleReadReceipt(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: { conversationId: string; messageId: string; senderId: string },
  ) {
    const readerId = this.connectedUsers.get(client.id);
    await this.messagesService.markAsRead(data.messageId);
    this.server.to(`user:${data.senderId}`).emit("message:read_receipt", {
      conversationId: data.conversationId,
      readerId,
      messageId: data.messageId,
    });
  }
}
