interface ProtoField {
  index: number;
  type: number;
  uint: bigint;
  blobIndex: number;
}

function writeVarint(destination: number[], input: bigint): void {
  let value = input & 0xffffffffn;
  while (value >= 0x80n) {
    destination.push(Number((value & 0x7fn) | 0x80n));
    value >>= 7n;
  }
  destination.push(Number(value));
}

export class ProtoBuf {
  private readonly fields: ProtoField[] = [];
  private readonly blobs: Buffer[] = [];

  putVarint(index: number, value: number | bigint): void {
    this.fields.push({
      index,
      type: 0,
      uint: BigInt(value),
      blobIndex: -1,
    });
  }

  putBytes(index: number, data: Uint8Array): void {
    this.blobs.push(Buffer.from(data));
    this.fields.push({
      index,
      type: 2,
      uint: 0n,
      blobIndex: this.blobs.length - 1,
    });
  }

  putUtf8(index: number, value: string): void {
    this.putBytes(index, Buffer.from(value, 'utf8'));
  }

  putProtobuf(index: number, nested: ProtoBuf): void {
    this.putBytes(index, nested.toBuffer());
  }

  toBuffer(): Buffer {
    const out: number[] = [];
    for (const field of this.fields) {
      const key = (BigInt(field.index) << 3n) | BigInt(field.type & 7);
      writeVarint(out, key);
      switch (field.type) {
        case 5: {
          const buffer = Buffer.alloc(4);
          buffer.writeUInt32LE(Number(field.uint & 0xffffffffn), 0);
          out.push(...buffer);
          break;
        }
        case 1: {
          const buffer = Buffer.alloc(8);
          buffer.writeBigUInt64LE(field.uint & 0xffffffffffffffffn, 0);
          out.push(...buffer);
          break;
        }
        case 0:
          writeVarint(out, field.uint);
          break;
        case 2: {
          const blob = this.blobs[field.blobIndex]!;
          writeVarint(out, BigInt(blob.length));
          out.push(...blob);
          break;
        }
        default:
          break;
      }
    }
    return Buffer.from(out);
  }
}
