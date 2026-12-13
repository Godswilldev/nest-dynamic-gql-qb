import { Column, Entity, ManyToMany, PrimaryGeneratedColumn, type Relation } from "typeorm";
import { Environment } from "./environment.entity";

@Entity({ name: "tags" })
export class Tag {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: "varchar", length: 50 })
  label!: string;

  // Inverse (non-owning) side of the many-to-many, so both sides are covered.
  @ManyToMany(() => Environment, (environment) => environment.tags)
  environments!: Relation<Environment[]>;
}
